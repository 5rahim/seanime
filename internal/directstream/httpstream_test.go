package directstream

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"seanime/internal/api/anilist"
	"seanime/internal/events"
	"seanime/internal/mkvparser"
	"seanime/internal/nativeplayer"
	"seanime/internal/player"
	"seanime/internal/util"
	httputil "seanime/internal/util/http"
	"seanime/internal/util/result"

	"github.com/samber/mo"
	"github.com/stretchr/testify/require"
)

func newHTTPStreamTestManager() *Manager {
	return &Manager{
		Logger:      util.NewLogger(),
		playbackCtx: context.Background(),
	}
}

func newTestNakamaStream(manager *Manager, streamURL string, token string) *Nakama {
	return &Nakama{
		httpBaseStream: httpBaseStream{
			streamUrl: streamURL,
			requestHeaders: http.Header{
				"X-Seanime-Nakama-Token": []string{token},
			},
			headResponseHeaders: http.Header{
				"X-Seanime-Nakama-Token": []string{token},
			},
			BaseStream: BaseStream{
				manager:               manager,
				logger:                manager.Logger,
				subtitleEventCache:    result.NewMap[string, *mkvparser.SubtitleEvent](),
				activeSubtitleStreams: result.NewMap[string, *SubtitleStream](),
			},
		},
	}
}

func TestNakamaLoadContentTypeUsesSharedRequestHeaders(t *testing.T) {
	const token = "nakama-secret"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, token, r.Header.Get("X-Seanime-Nakama-Token"))
		require.Equal(t, http.MethodHead, r.Method)

		w.Header().Set("Content-Type", "video/mp4")
		w.Header().Set("Content-Length", "6")
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	manager := newHTTPStreamTestManager()
	stream := newTestNakamaStream(manager, server.URL+"/video.mp4", token)

	require.Equal(t, "video/mp4", stream.LoadContentType())
	require.Equal(t, int64(6), stream.contentLength)
}

func TestNakamaGetStreamHandlerPreservesHeadResponseToken(t *testing.T) {
	const token = "nakama-secret"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, token, r.Header.Get("X-Seanime-Nakama-Token"))
		require.Equal(t, http.MethodHead, r.Method)

		w.Header().Set("Content-Type", "video/mp4")
		w.Header().Set("Content-Length", "6")
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	manager := newHTTPStreamTestManager()
	stream := newTestNakamaStream(manager, server.URL+"/video.mp4", token)
	stream.playbackInfo = &player.PlaybackInfo{MkvMetadataParser: mo.None[*mkvparser.MetadataParser]()}

	require.Equal(t, "video/mp4", stream.LoadContentType())

	req := httptest.NewRequest(http.MethodHead, "/api/v1/directstream/stream", nil)
	rec := httptest.NewRecorder()

	stream.GetStreamHandler().ServeHTTP(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)
	require.Equal(t, token, rec.Header().Get("X-Seanime-Nakama-Token"))
	require.Equal(t, "video/mp4", rec.Header().Get("Content-Type"))
	require.Equal(t, "6", rec.Header().Get("Content-Length"))
}

func TestNakamaGetStreamHandlerProxiesWithSharedRequestHeaders(t *testing.T) {
	const token = "nakama-secret"
	payload := []byte("abcdef")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, token, r.Header.Get("X-Seanime-Nakama-Token"))

		switch r.Method {
		case http.MethodHead:
			w.Header().Set("Content-Type", "video/mp4")
			w.Header().Set("Content-Length", strconv.Itoa(len(payload)))
			w.WriteHeader(http.StatusOK)
		case http.MethodGet:
			require.Equal(t, "bytes=0-3", r.Header.Get("Range"))
			w.Header().Set("Content-Type", "video/mp4")
			w.Header().Set("Content-Length", "4")
			w.Header().Set("Content-Range", fmt.Sprintf("bytes 0-3/%d", len(payload)))
			w.WriteHeader(http.StatusPartialContent)
			_, _ = w.Write(payload[:4])
		default:
			t.Fatalf("unexpected method: %s", r.Method)
		}
	}))
	defer server.Close()

	manager := newHTTPStreamTestManager()
	stream := newTestNakamaStream(manager, server.URL+"/video.mp4", token)
	stream.playbackInfo = &player.PlaybackInfo{MkvMetadataParser: mo.None[*mkvparser.MetadataParser]()}

	require.Equal(t, "video/mp4", stream.LoadContentType())

	req := httptest.NewRequest(http.MethodGet, "/api/v1/directstream/stream", nil)
	req.Header.Set("Range", "bytes=0-3")
	rec := httptest.NewRecorder()

	stream.GetStreamHandler().ServeHTTP(rec, req)

	require.Equal(t, http.StatusPartialContent, rec.Code)
	require.Equal(t, "abcd", rec.Body.String())
	require.Equal(t, "video/mp4", rec.Header().Get("Content-Type"))
}

func TestNakamaMetadataReaderCarriesHeadersAcrossRangeRequests(t *testing.T) {
	const token = "nakama-secret"
	payload := []byte("abcdef")
	requestCount := atomic.Int64{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestCount.Add(1)
		require.Equal(t, token, r.Header.Get("X-Seanime-Nakama-Token"))

		if r.Method == http.MethodHead {
			w.Header().Set("Content-Length", strconv.Itoa(len(payload)))
			w.WriteHeader(http.StatusOK)
			return
		}

		rangeHeader := r.Header.Get("Range")
		if rangeHeader == "" {
			w.Header().Set("Content-Length", strconv.Itoa(len(payload)))
			_, _ = w.Write(payload)
			return
		}

		startStr := strings.TrimPrefix(rangeHeader, "bytes=")
		startStr = strings.TrimSuffix(startStr, "-")
		start, err := strconv.Atoi(startStr)
		require.NoError(t, err)

		w.Header().Set("Content-Length", strconv.Itoa(len(payload)-start))
		w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, len(payload)-1, len(payload)))
		w.WriteHeader(http.StatusPartialContent)
		_, _ = w.Write(payload[start:])
	}))
	defer server.Close()

	manager := newHTTPStreamTestManager()
	stream := newTestNakamaStream(manager, server.URL+"/video.mkv", token)

	reader, err := stream.newMetadataReader()
	require.NoError(t, err)
	defer reader.Close()
	require.Zero(t, requestCount.Load())

	first := make([]byte, 3)
	_, err = io.ReadFull(reader, first)
	require.NoError(t, err)
	require.Equal(t, "abc", string(first))

	_, err = reader.Seek(2, io.SeekStart)
	require.NoError(t, err)

	second := make([]byte, 3)
	_, err = io.ReadFull(reader, second)
	require.NoError(t, err)
	require.Equal(t, "cde", string(second))
}

func TestNakamaMetadataReaderStartsAtRequestedRange(t *testing.T) {
	const token = "nakama-secret"
	payload := []byte("abcdefgh")
	ranges := make(chan string, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, token, r.Header.Get("X-Seanime-Nakama-Token"))
		ranges <- r.Header.Get("Range")
		w.Header().Set("Content-Range", "bytes 4-7/8")
		w.WriteHeader(http.StatusPartialContent)
		_, _ = w.Write(payload[4:])
	}))
	defer server.Close()

	manager := newHTTPStreamTestManager()
	stream := newTestNakamaStream(manager, server.URL+"/video.mkv", token)
	reader, err := stream.newMetadataReader()
	require.NoError(t, err)
	defer reader.Close()

	_, err = reader.Seek(4, io.SeekStart)
	require.NoError(t, err)
	buf := make([]byte, 4)
	_, err = io.ReadFull(reader, buf)
	require.NoError(t, err)
	require.Equal(t, "efgh", string(buf))
	require.Equal(t, "bytes=4-", <-ranges)
}

func buildTestHTTPSubtitledMKV(t *testing.T) []byte {
	t.Helper()
	ffmpegPath, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg not available")
	}

	dir := t.TempDir()
	assPath := filepath.Join(dir, "subs.ass")
	assContent := `[Script Info]
Title: Test
ScriptType: v4.00+
PlayResX: 320
PlayResY: 240

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,20,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,1,0,2,10,10,10,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.20,0:00:01.20,Default,,0,0,0,,Line One
Dialogue: 0,0:00:02.20,0:00:03.20,Default,,0,0,0,,Line Two
Dialogue: 0,0:00:04.20,0:00:05.20,Default,,0,0,0,,Line Three
Dialogue: 0,0:00:06.20,0:00:07.20,Default,,0,0,0,,Line Four
`
	require.NoError(t, os.WriteFile(assPath, []byte(assContent), 0o644))

	mkvPath := filepath.Join(dir, "sample.mkv")
	cmd := exec.Command(ffmpegPath,
		"-y",
		"-f", "lavfi", "-i", "testsrc2=s=320x240:r=10:d=8",
		"-i", assPath,
		"-c:v", "libx264", "-g", "10", "-crf", "24",
		"-c:s", "ass",
		"-cluster_time_limit", "1000",
		mkvPath,
	)
	out, err := cmd.CombinedOutput()
	require.NoError(t, err, "ffmpeg failed: %s", string(out))

	data, err := os.ReadFile(mkvPath)
	require.NoError(t, err)
	return data
}

func TestHTTPStreamEndToEndTapsSubtitlesAndCachesWithoutExtraUpstreamRequests(t *testing.T) {
	t.Cleanup(httputil.ResetHostCooldowns)
	data := buildTestHTTPSubtitledMKV(t)

	var headCount atomic.Int64
	var getCount atomic.Int64
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodHead {
			headCount.Add(1)
			w.Header().Set("Content-Type", "video/x-matroska")
			w.Header().Set("Content-Length", strconv.Itoa(len(data)))
			w.Header().Set("Accept-Ranges", "bytes")
			w.WriteHeader(http.StatusOK)
			return
		}
		getCount.Add(1)
		start := int64(0)
		end := int64(len(data) - 1)
		if rh := r.Header.Get("Range"); rh != "" {
			ranges, err := httputil.ParseRange(rh, int64(len(data)))
			require.NoError(t, err)
			start = ranges[0].Start
			end = start + ranges[0].Length - 1
		}
		w.Header().Set("Content-Type", "video/x-matroska")
		w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, end, len(data)))
		w.Header().Set("Content-Length", strconv.FormatInt(end-start+1, 10))
		w.WriteHeader(http.StatusPartialContent)
		_, _ = w.Write(data[start : end+1])
	}))
	defer server.Close()

	logger := util.NewLogger()
	ws := events.NewMockWSEventManager(logger)
	np := nativeplayer.New(nativeplayer.NewNativePlayerOptions{
		WsEventManager: ws,
		Logger:         logger,
		VideoCore:      subtitleTestVideoCore{},
	})
	playbackCtx, playbackCancel := context.WithCancel(context.Background())
	manager := &Manager{
		Logger:                logger,
		wsEventManager:        ws,
		nativePlayer:          np,
		playbackCtx:           playbackCtx,
		playbackCtxCancelFunc: playbackCancel,
		currentPlaybackTarget: PlaybackTargetVideoCore,
	}

	stream := &DebridStream{
		httpBaseStream: httpBaseStream{
			streamUrl: server.URL + "/episode.mkv",
			BaseStream: BaseStream{
				manager:               manager,
				logger:                logger,
				clientId:              "client-1",
				media:                 &anilist.BaseAnime{ID: 1},
				subtitleEventCache:    result.NewMap[string, *mkvparser.SubtitleEvent](),
				activeSubtitleStreams: result.NewMap[string, *SubtitleStream](),
			},
		},
	}
	t.Cleanup(func() {
		stream.Terminate()
	})

	playbackInfo, err := stream.LoadPlaybackInfo()
	require.NoError(t, err)
	require.NotNil(t, playbackInfo.MkvMetadata)
	require.NotEmpty(t, playbackInfo.MkvMetadata.SubtitleTracks)
	require.NotEmpty(t, playbackInfo.MkvMetadata.Cues)

	// LoadContentType must issue only a single HEAD request.
	require.Equal(t, int64(1), headCount.Load())

	getsAfterMetadata := getCount.Load()

	// Bounded header probe already read during metadata parsing should hit FileStream cache (0 upstream GETs).
	probeReq := httptest.NewRequest(http.MethodGet, "/api/v1/directstream/stream", nil)
	probeReq.Header.Set("Range", "bytes=0-63")
	probeRec := httptest.NewRecorder()
	stream.GetStreamHandler().ServeHTTP(probeRec, probeReq)
	require.Equal(t, http.StatusPartialContent, probeRec.Code)
	require.Equal(t, getsAfterMetadata, getCount.Load(), "cached header probe should not contact upstream")

	// Stream first chunk and contiguous second chunk via proxy, tapping FileStream for subtitles.
	split := int64(len(data) / 2)
	req1 := httptest.NewRequest(http.MethodGet, "/api/v1/directstream/stream", nil)
	req1.Header.Set("Range", fmt.Sprintf("bytes=0-%d", split-1))
	rec1 := httptest.NewRecorder()
	stream.GetStreamHandler().ServeHTTP(rec1, req1)
	require.Equal(t, http.StatusPartialContent, rec1.Code)
	require.Equal(t, getsAfterMetadata+1, getCount.Load())

	req2 := httptest.NewRequest(http.MethodGet, "/api/v1/directstream/stream", nil)
	req2.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", split, len(data)-1))
	rec2 := httptest.NewRecorder()
	stream.GetStreamHandler().ServeHTTP(rec2, req2)
	require.Equal(t, http.StatusPartialContent, rec2.Code)
	require.Equal(t, getsAfterMetadata+2, getCount.Load())

	require.Eventually(t, func() bool {
		count := 0
		stream.subtitleEventCache.Range(func(_ string, _ *mkvparser.SubtitleEvent) bool {
			count++
			return true
		})
		return count >= 3
	}, 3*time.Second, 20*time.Millisecond, "tapped FileStream should extract subtitles without extra upstream GETs")

	// A SeekedEvent for an HTTP stream must not open an extra upstream HttpReadSeeker.
	getsBeforeSeek := getCount.Load()
	manager.startSubtitleStreamForTime(stream, playbackInfo, 4.0, 8.0)
	time.Sleep(50 * time.Millisecond)
	require.Equal(t, getsBeforeSeek, getCount.Load())
	require.NotEmpty(t, ws.Events())

	// Seeking directly to a nonzero cue position on a fresh HTTP stream should also tap subtitles via FileStream.
	cuePos := int64(playbackInfo.MkvMetadata.Cues[len(playbackInfo.MkvMetadata.Cues)/2].Position)
	require.Greater(t, cuePos, int64(0))

	seekStream := &DebridStream{
		httpBaseStream: httpBaseStream{
			streamUrl: server.URL + "/episode.mkv",
			BaseStream: BaseStream{
				manager:               manager,
				logger:                logger,
				clientId:              "client-1",
				media:                 &anilist.BaseAnime{ID: 1},
				subtitleEventCache:    result.NewMap[string, *mkvparser.SubtitleEvent](),
				activeSubtitleStreams: result.NewMap[string, *SubtitleStream](),
			},
		},
	}
	t.Cleanup(func() {
		seekStream.Terminate()
	})
	_, err = seekStream.LoadPlaybackInfo()
	require.NoError(t, err)

	getsBeforeJump := getCount.Load()
	jumpReq := httptest.NewRequest(http.MethodGet, "/api/v1/directstream/stream", nil)
	jumpReq.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", cuePos, len(data)-1))
	jumpRec := httptest.NewRecorder()
	seekStream.GetStreamHandler().ServeHTTP(jumpRec, jumpReq)
	require.Equal(t, http.StatusPartialContent, jumpRec.Code)
	require.Equal(t, getsBeforeJump+1, getCount.Load(), "seek proxy should make a single upstream GET for both video and subtitles")

	require.Eventually(t, func() bool {
		count := 0
		seekStream.subtitleEventCache.Range(func(_ string, _ *mkvparser.SubtitleEvent) bool {
			count++
			return true
		})
		return count >= 1
	}, 3*time.Second, 20*time.Millisecond, "seek proxy tap should extract remaining subtitles from cue offset")
}

func TestHTTPStreamRateLimitCooldownAndEpisodeSwitch(t *testing.T) {
	t.Cleanup(httputil.ResetHostCooldowns)

	var getHits atomic.Int64
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodHead {
			w.Header().Set("Content-Type", "video/x-matroska")
			w.Header().Set("Content-Length", "4096")
			w.WriteHeader(http.StatusOK)
			return
		}
		getHits.Add(1)
		w.Header().Set("Retry-After", "30")
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer server.Close()

	manager := newHTTPStreamTestManager()
	stream := newTestNakamaStream(manager, server.URL+"/video.mkv", "token")
	stream.playbackInfo = &player.PlaybackInfo{MkvMetadataParser: mo.None[*mkvparser.MetadataParser]()}
	require.Equal(t, "video/x-matroska", stream.LoadContentType())

	req1 := httptest.NewRequest(http.MethodGet, "/api/v1/directstream/stream", nil)
	req1.Header.Set("Range", "bytes=0-1023")
	rec1 := httptest.NewRecorder()
	stream.GetStreamHandler().ServeHTTP(rec1, req1)
	require.Equal(t, http.StatusTooManyRequests, rec1.Code)
	require.Equal(t, "30", rec1.Header().Get("Retry-After"))
	require.Equal(t, int64(1), getHits.Load())

	// Second request during cooldown returns 429 locally without hitting the server.
	req2 := httptest.NewRequest(http.MethodGet, "/api/v1/directstream/stream", nil)
	req2.Header.Set("Range", "bytes=1024-2047")
	rec2 := httptest.NewRecorder()
	stream.GetStreamHandler().ServeHTTP(rec2, req2)
	require.Equal(t, http.StatusTooManyRequests, rec2.Code)
	require.NotEmpty(t, rec2.Header().Get("Retry-After"))
	require.Equal(t, int64(1), getHits.Load())

	stream.Terminate()
}
