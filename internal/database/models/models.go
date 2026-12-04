package models

import (
	"database/sql/driver"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/goccy/go-json"
)

type BaseModel struct {
	ID        uint      `gorm:"primarykey" json:"id"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type Token struct {
	BaseModel
	Value string `json:"value"`
}

type Account struct {
	BaseModel
	Username string `gorm:"column:username" json:"username"`
	Token    string `gorm:"column:token" json:"token"`
	Viewer   []byte `gorm:"column:viewer" json:"viewer"`
}

// +---------------------+
// |     LocalFiles      |
// +---------------------+

type LocalFiles struct {
	BaseModel
	Value []byte `gorm:"column:value" json:"value"`
}

type ShelvedLocalFiles struct {
	BaseModel
	Value []byte `gorm:"column:value" json:"value"`
}

// +---------------------+
// |       Settings      |
// +---------------------+

type Settings struct {
	BaseModel
	Library        *LibrarySettings        `gorm:"embedded" json:"library"`
	MediaPlayer    *MediaPlayerSettings    `gorm:"embedded" json:"mediaPlayer"`
	Torrent        *TorrentSettings        `gorm:"embedded" json:"torrent"`
	Manga          *MangaSettings          `gorm:"embedded" json:"manga"`
	Anilist        *AnilistSettings        `gorm:"embedded" json:"anilist"`
	ListSync       *ListSyncSettings       `gorm:"embedded" json:"listSync"`
	AutoDownloader *AutoDownloaderSettings `gorm:"embedded" json:"autoDownloader"`
	Discord        *DiscordSettings        `gorm:"embedded" json:"discord"`
	Notifications  *NotificationSettings   `gorm:"embedded" json:"notifications"`
	Nakama         *NakamaSettings         `gorm:"embedded;embeddedPrefix:nakama_" json:"nakama"`
	App            *AppSettings            `gorm:"embedded" json:"app"`
}

type AppSettings struct {
	// Proxy is the HTTP/SOCKS5 proxy URL used for the app's outbound HTTP traffic. Empty disables it.
	Proxy string `gorm:"column:app_proxy" json:"proxy"`
	// EnableLanczosImageResize enables high-quality (Lanczos) image resizing in the image proxy.
	EnableLanczosImageResize bool `gorm:"column:app_enable_lanczos_image_resize" json:"enableLanczosImageResize"`
}

type AnilistSettings struct {
	//AnilistClientId    string `gorm:"column:anilist_client_id" json:"anilistClientId"`
	HideAudienceScore  bool `gorm:"column:hide_audience_score" json:"hideAudienceScore"`
	EnableAdultContent bool `gorm:"column:enable_adult_content" json:"enableAdultContent"`
	BlurAdultContent   bool `gorm:"column:blur_adult_content" json:"blurAdultContent"`
	DisableCacheLayer  bool `gorm:"column:disable_cache_layer" json:"disableCacheLayer"`
}

type LibrarySettings struct {
	LibraryPath        string `gorm:"column:library_path" json:"libraryPath"`
	AutoUpdateProgress bool   `gorm:"column:auto_update_progress" json:"autoUpdateProgress"`
	DisableUpdateCheck bool   `gorm:"column:disable_update_check" json:"disableUpdateCheck"`
	TorrentProvider    string `gorm:"column:torrent_provider" json:"torrentProvider"`
	// DEPRECATED
	AutoSelectTorrentProvider       string `gorm:"column:auto_select_torrent_provider" json:"autoSelectTorrentProvider"`
	AutoScan                        bool   `gorm:"column:auto_scan" json:"autoScan"`
	EnableOnlinestream              bool   `gorm:"column:enable_onlinestream" json:"enableOnlinestream"`
	IncludeOnlineStreamingInLibrary bool   `gorm:"column:include_online_streaming_in_library" json:"includeOnlineStreamingInLibrary"`
	DisableAnimeCardTrailers        bool   `gorm:"column:disable_anime_card_trailers" json:"disableAnimeCardTrailers"`
	EnableManga                     bool   `gorm:"column:enable_manga" json:"enableManga"`
	DOHProvider                     string `gorm:"column:doh_provider" json:"dohProvider"`
	OpenTorrentClientOnStart        bool   `gorm:"column:open_torrent_client_on_start" json:"openTorrentClientOnStart"`
	OpenWebURLOnStart               bool   `gorm:"column:open_web_url_on_start" json:"openWebURLOnStart"`
	RefreshLibraryOnStart           bool   `gorm:"column:refresh_library_on_start" json:"refreshLibraryOnStart"`
	// v2.1+
	AutoPlayNextEpisode bool `gorm:"column:auto_play_next_episode" json:"autoPlayNextEpisode"`
	// v2.2+
	EnableWatchContinuity    bool         `gorm:"column:enable_watch_continuity" json:"enableWatchContinuity"`
	LibraryPaths             LibraryPaths `gorm:"column:library_paths;type:text" json:"libraryPaths"`
	AutoSyncOfflineLocalData bool         `gorm:"column:auto_sync_offline_local_data" json:"autoSyncOfflineLocalData"`
	// v2.6+
	ScannerMatchingThreshold float64 `gorm:"column:scanner_matching_threshold" json:"scannerMatchingThreshold"`
	ScannerMatchingAlgorithm string  `gorm:"column:scanner_matching_algorithm" json:"scannerMatchingAlgorithm"`
	// v2.9+
	AutoSyncToLocalAccount      bool `gorm:"column:auto_sync_to_local_account" json:"autoSyncToLocalAccount"`
	AutoSaveCurrentMediaOffline bool `gorm:"column:auto_save_current_media_offline" json:"autoSaveCurrentMediaOffline"`
	// v3+
	UseFallbackMetadataProvider bool `gorm:"column:use_fallback_metadata_provider" json:"useFallbackMetadataProvider"`
	// v3.5+
	ScannerUseLegacyMatching bool   `gorm:"column:scanner_use_legacy_matching" json:"scannerUseLegacyMatching"`
	ScannerConfig            string `gorm:"column:scanner_config" json:"scannerConfig"`
	UpdateChannel            string `gorm:"column:update_channel" json:"updateChannel"` // "github", "seanime", "seanime_nightly"
	// v3.7.0+
	EnableExtensionSecureMode bool   `gorm:"column:enable_extension_secure_mode" json:"enableExtensionSecureMode"`
	DefaultPlaybackSource     string `gorm:"column:default_playback_source" json:"defaultPlaybackSource"` // "", "library", "torrentstream", "debridstream", "onlinestream", "ext:[extensionId]"
	ShowTorrentAvailability   bool   `gorm:"column:show_torrent_availability" json:"showTorrentAvailability"`
}

func (o *LibrarySettings) GetLibraryPaths() (ret []string) {
	ret = append(ret, o.LibraryPath)
	ret = append(ret, o.LibraryPaths...)
	return
}

type LibraryPaths []string

func (o *LibraryPaths) Scan(src interface{}) error {
	str, ok := src.(string)
	if !ok {
		return errors.New("src value cannot cast to string")
	}
	*o = strings.Split(str, ",")
	return nil
}
func (o LibraryPaths) Value() (driver.Value, error) {
	if len(o) == 0 {
		return nil, nil
	}
	return strings.Join(o, ","), nil
}

type NakamaSettings struct {
	Enabled bool `gorm:"column:enabled" json:"enabled"`
	// Username is the name used to identify a peer or host.
	Username string `gorm:"column:username" json:"username"`
	// IsHost allows the server to act as a host for other clients. This requires a password to be set.
	IsHost               bool   `gorm:"column:is_host" json:"isHost"`
	HostPassword         string `gorm:"column:host_password" json:"hostPassword"`
	RemoteServerURL      string `gorm:"column:remote_server_url" json:"remoteServerURL"`
	RemoteServerPassword string `gorm:"column:remote_server_password" json:"remoteServerPassword"`
	// IncludeNakamaAnimeLibrary adds the local anime library of the host to the connected clients.
	IncludeNakamaAnimeLibrary bool `gorm:"column:include_nakama_anime_library" json:"includeNakamaAnimeLibrary"`
	// HostShareLocalAnimeLibrary shares the local anime library to connected clients
	HostShareLocalAnimeLibrary bool `gorm:"column:host_share_local_anime_library" json:"hostShareLocalAnimeLibrary"`
	// HostUnsharedAnimeIds is a list of anime IDs that should not be shared with connected clients.
	HostUnsharedAnimeIds IntSlice `gorm:"column:host_unshared_anime_ids;type:text" json:"hostUnsharedAnimeIds"`
	// HostEnablePortForwarding enables port forwarding.
	HostEnablePortForwarding bool `gorm:"column:host_enable_port_forwarding" json:"hostEnablePortForwarding"`
}

type IntSlice []int

func (o *IntSlice) Scan(src interface{}) error {
	str, ok := src.(string)
	if !ok {
		return errors.New("src value cannot cast to string")
	}
	ids := strings.Split(str, ",")
	*o = make(IntSlice, len(ids))
	for i, id := range ids {
		(*o)[i], _ = strconv.Atoi(id)
	}
	return nil
}
func (o IntSlice) Value() (driver.Value, error) {
	if len(o) == 0 {
		return nil, nil
	}
	strs := make([]string, len(o))
	for i, id := range o {
		strs[i] = strconv.Itoa(id)
	}
	return strings.Join(strs, ","), nil
}

type MangaSettings struct {
	DefaultProvider        string       `gorm:"column:default_manga_provider" json:"defaultMangaProvider"`
	AutoUpdateProgress     bool         `gorm:"column:manga_auto_update_progress" json:"mangaAutoUpdateProgress"`
	LocalSourceDirectory   string       `gorm:"column:manga_local_source_directory" json:"mangaLocalSourceDirectory"`
	LocalSourceDirectories LibraryPaths `gorm:"column:manga_local_source_directories;type:text" json:"mangaLocalSourceDirectories"`
}

type MediaPlayerSettings struct {
	Default                   string `gorm:"column:default_player" json:"defaultPlayer"` // "vlc" or "mpc-hc"
	Host                      string `gorm:"column:player_host" json:"host"`
	VlcUsername               string `gorm:"column:vlc_username" json:"vlcUsername"`
	VlcPassword               string `gorm:"column:vlc_password" json:"vlcPassword"`
	VlcPort                   int    `gorm:"column:vlc_port" json:"vlcPort"`
	VlcPath                   string `gorm:"column:vlc_path" json:"vlcPath"`
	MpcPort                   int    `gorm:"column:mpc_port" json:"mpcPort"`
	MpcPath                   string `gorm:"column:mpc_path" json:"mpcPath"`
	MpvSocket                 string `gorm:"column:mpv_socket" json:"mpvSocket"`
	MpvPath                   string `gorm:"column:mpv_path" json:"mpvPath"`
	MpvArgs                   string `gorm:"column:mpv_args" json:"mpvArgs"`
	IinaSocket                string `gorm:"column:iina_socket" json:"iinaSocket"`
	IinaPath                  string `gorm:"column:iina_path" json:"iinaPath"`
	IinaArgs                  string `gorm:"column:iina_args" json:"iinaArgs"`
	VcTranslate               bool   `gorm:"column:vc_translate" json:"vcTranslate"`
	VcTranslateTargetLanguage string `gorm:"column:vc_translate_target_language" json:"vcTranslateTargetLanguage"`
	VcTranslateProvider       string `gorm:"column:vc_translate_provider" json:"vcTranslateProvider"`
	VcTranslateApiKey         string `gorm:"column:vc_translate_api_key" json:"vcTranslateApiKey"`
	VcTranslateBaseUrl        string `gorm:"column:vc_translate_base_url" json:"vcTranslateBaseUrl"`
	VcTranslateModel          string `gorm:"column:vc_translate_model" json:"vcTranslateModel"`
	MpvPrismLogging           bool   `gorm:"column:mpv_prism_logging" json:"mpvPrismLogging"`
	MpvPrismEnabled           bool   `gorm:"column:mpv_prism_enabled" json:"mpvPrismEnabled"`
	ScreenshotDir             string `gorm:"column:screenshot_dir" json:"screenshotDir"`
}

type TorrentSettings struct {
	Default                   string `gorm:"column:default_torrent_client" json:"defaultTorrentClient"`
	QBittorrentPath           string `gorm:"column:qbittorrent_path" json:"qbittorrentPath"`
	QBittorrentHost           string `gorm:"column:qbittorrent_host" json:"qbittorrentHost"`
	QBittorrentPort           int    `gorm:"column:qbittorrent_port" json:"qbittorrentPort"`
	QBittorrentUsername       string `gorm:"column:qbittorrent_username" json:"qbittorrentUsername"`
	QBittorrentPassword       string `gorm:"column:qbittorrent_password" json:"qbittorrentPassword"`
	QBittorrentTags           string `gorm:"column:qbittorrent_tags" json:"qbittorrentTags"`
	QBittorrentCategory       string `gorm:"column:qbittorrent_category" json:"qbittorrentCategory"`
	TransmissionPath          string `gorm:"column:transmission_path" json:"transmissionPath"`
	TransmissionHost          string `gorm:"column:transmission_host" json:"transmissionHost"`
	TransmissionPort          int    `gorm:"column:transmission_port" json:"transmissionPort"`
	TransmissionUsername      string `gorm:"column:transmission_username" json:"transmissionUsername"`
	TransmissionPassword      string `gorm:"column:transmission_password" json:"transmissionPassword"`
	SeanimePort               int    `gorm:"column:seanime_port" json:"seanimePort"`
	SeanimeMaxConnections     int    `gorm:"column:seanime_max_connections" json:"seanimeMaxConnections"`
	SeanimeDownloadLimit      int    `gorm:"column:seanime_download_limit" json:"seanimeDownloadLimit"`
	SeanimeUploadLimit        int    `gorm:"column:seanime_upload_limit" json:"seanimeUploadLimit"`
	SeanimeMaxActiveDownloads int    `gorm:"column:seanime_max_active_downloads" json:"seanimeMaxActiveDownloads"`
	// v2.1+
	ShowActiveTorrentCount bool `gorm:"column:show_active_torrent_count" json:"showActiveTorrentCount"`
	// v2.2+
	// DEPRECATED, no longer used
	HideTorrentList bool `gorm:"column:hide_torrent_list" json:"hideTorrentList"`
}

type LocalTorrent struct {
	BaseModel
	Hash           string `gorm:"column:hash;uniqueIndex" json:"hash"`
	Magnet         string `gorm:"column:magnet;type:text" json:"magnet"`
	Name           string `gorm:"column:name" json:"name"`
	Destination    string `gorm:"column:destination" json:"destination"`
	Paused         bool   `gorm:"column:paused" json:"paused"`
	QueueIndex     int    `gorm:"column:queue_index;index" json:"queueIndex"`
	ForceStart     bool   `gorm:"column:force_start" json:"forceStart"`
	Sequential     bool   `gorm:"column:sequential" json:"sequential"`
	FilePriorities string `gorm:"column:file_priorities;type:text" json:"-"`
	Length         int64  `gorm:"column:length" json:"length"`
	Completed      int64  `gorm:"column:completed" json:"completed"`
}

type ListSyncSettings struct {
	Automatic bool   `gorm:"column:automatic_sync" json:"automatic"`
	Origin    string `gorm:"column:sync_origin" json:"origin"`
}

type DiscordSettings struct {
	EnableRichPresence                      bool `gorm:"column:enable_rich_presence" json:"enableRichPresence"`
	EnableAnimeRichPresence                 bool `gorm:"column:enable_anime_rich_presence" json:"enableAnimeRichPresence"`
	EnableMangaRichPresence                 bool `gorm:"column:enable_manga_rich_presence" json:"enableMangaRichPresence"`
	RichPresenceHideSeanimeRepositoryButton bool `gorm:"column:rich_presence_hide_seanime_repository_button" json:"richPresenceHideSeanimeRepositoryButton"`
	RichPresenceShowAniListMediaButton      bool `gorm:"column:rich_presence_show_anilist_media_button" json:"richPresenceShowAniListMediaButton"`
	RichPresenceShowAniListProfileButton    bool `gorm:"column:rich_presence_show_anilist_profile_button" json:"richPresenceShowAniListProfileButton"`
	RichPresenceUseMediaTitleStatus         bool `gorm:"column:rich_presence_use_media_title_status;default:true" json:"richPresenceUseMediaTitleStatus"`
}

type NotificationSettings struct {
	DisableNotifications               bool `gorm:"column:disable_notifications" json:"disableNotifications"`
	DisableAutoDownloaderNotifications bool `gorm:"column:disable_auto_downloader_notifications" json:"disableAutoDownloaderNotifications"`
	DisableAutoScannerNotifications    bool `gorm:"column:disable_auto_scanner_notifications" json:"disableAutoScannerNotifications"`
}

// +---------------------+
// |         MAL         |
// +---------------------+

type Mal struct {
	BaseModel
	Username       string    `gorm:"column:username" json:"username"`
	AccessToken    string    `gorm:"column:access_token" json:"accessToken"`
	RefreshToken   string    `gorm:"column:refresh_token" json:"refreshToken"`
	TokenExpiresAt time.Time `gorm:"column:token_expires_at" json:"tokenExpiresAt"`
}

// +---------------------+
// |    Scan Summary     |
// +---------------------+

type ScanSummary struct {
	BaseModel
	Value []byte `gorm:"column:value" json:"value"`
}

// +---------------------+
// |   Auto Downloader   |
// +---------------------+

type AutoDownloaderRule struct {
	BaseModel
	Value []byte `gorm:"column:value" json:"value"`
}

type AutoDownloaderProfile struct {
	BaseModel
	Value []byte `gorm:"column:value" json:"value"`
}

// +---------------------+
// |     Auto Select     |
// +---------------------+

type AutoSelectProfile struct {
	BaseModel
	Value []byte `gorm:"column:value" json:"value"`
}

type AutoDownloaderItem struct {
	BaseModel
	RuleID      uint      `gorm:"column:rule_id" json:"ruleId"`
	MediaID     int       `gorm:"column:media_id" json:"mediaId"`
	Episode     int       `gorm:"column:episode" json:"episode"`
	Link        string    `gorm:"column:link" json:"link"`
	Hash        string    `gorm:"column:hash" json:"hash"`
	Magnet      string    `gorm:"column:magnet" json:"magnet"`
	TorrentName string    `gorm:"column:torrent_name" json:"torrentName"`
	Downloaded  bool      `gorm:"column:downloaded" json:"downloaded"`
	IsDelayed   bool      `gorm:"column:is_delayed" json:"isDelayed"`
	DelayUntil  time.Time `gorm:"column:delay_until" json:"delayUntil"`
	Score       int       `gorm:"column:score" json:"score"`
	TorrentData []byte    `gorm:"column:torrent_data" json:"-"` // Serialized NormalizedTorrent
}

type AutoDownloaderSettings struct {
	Provider              string `gorm:"column:auto_downloader_provider" json:"provider"`
	Interval              int    `gorm:"column:auto_downloader_interval" json:"interval"`
	Enabled               bool   `gorm:"column:auto_downloader_enabled" json:"enabled"`
	DownloadAutomatically bool   `gorm:"column:auto_downloader_download_automatically" json:"downloadAutomatically"`
	// DEPRECATED v3.4+
	EnableEnhancedQueries bool `gorm:"column:auto_downloader_enable_enhanced_queries" json:"enableEnhancedQueries"`
	EnableSeasonCheck     bool `gorm:"column:auto_downloader_enable_season_check" json:"enableSeasonCheck"`
	UseDebrid             bool `gorm:"column:auto_downloader_use_debrid" json:"useDebrid"`
}

// +---------------------+
// |     Media Entry     |
// +---------------------+

type SilencedMediaEntry struct {
	BaseModel
}

// +---------------------+
// |        Theme        |
// +---------------------+

type Theme struct {
	BaseModel
	// Main
	EnableColorSettings              bool   `gorm:"column:enable_color_settings" json:"enableColorSettings"`
	BackgroundColor                  string `gorm:"column:background_color" json:"backgroundColor"`
	AccentColor                      string `gorm:"column:accent_color" json:"accentColor"`
	SidebarBackgroundColor           string `gorm:"column:sidebar_background_color" json:"sidebarBackgroundColor"`  // DEPRECATED
	AnimeEntryScreenLayout           string `gorm:"column:anime_entry_screen_layout" json:"animeEntryScreenLayout"` // DEPRECATED
	ExpandSidebarOnHover             bool   `gorm:"column:expand_sidebar_on_hover" json:"expandSidebarOnHover"`
	HideTopNavbar                    bool   `gorm:"column:hide_top_navbar" json:"hideTopNavbar"`
	EnableMediaCardBlurredBackground bool   `gorm:"column:enable_media_card_blurred_background" json:"enableMediaCardBlurredBackground"`
	// Note: These are named "libraryScreen" but are used on all pages
	LibraryScreenCustomBackgroundImage   string `gorm:"column:library_screen_custom_background_image" json:"libraryScreenCustomBackgroundImage"`
	LibraryScreenCustomBackgroundOpacity int    `gorm:"column:library_screen_custom_background_opacity" json:"libraryScreenCustomBackgroundOpacity"`
	// Anime
	SmallerEpisodeCarouselSize bool `gorm:"column:smaller_episode_carousel_size" json:"smallerEpisodeCarouselSize"`
	// Library Screen (Anime & Manga)
	// LibraryScreenBannerType: "dynamic", "custom"
	LibraryScreenBannerType           string `gorm:"column:library_screen_banner_type" json:"libraryScreenBannerType"`
	LibraryScreenCustomBannerImage    string `gorm:"column:library_screen_custom_banner_image" json:"libraryScreenCustomBannerImage"`
	LibraryScreenCustomBannerPosition string `gorm:"column:library_screen_custom_banner_position" json:"libraryScreenCustomBannerPosition"`
	LibraryScreenCustomBannerOpacity  int    `gorm:"column:library_screen_custom_banner_opacity" json:"libraryScreenCustomBannerOpacity"`
	DisableLibraryScreenGenreSelector bool   `gorm:"column:disable_library_screen_genre_selector" json:"disableLibraryScreenGenreSelector"`

	LibraryScreenCustomBackgroundBlur string `gorm:"column:library_screen_custom_background_blur" json:"libraryScreenCustomBackgroundBlur"`
	EnableMediaPageBlurredBackground  bool   `gorm:"column:enable_media_page_blurred_background" json:"enableMediaPageBlurredBackground"`
	DisableSidebarTransparency        bool   `gorm:"column:disable_sidebar_transparency" json:"disableSidebarTransparency"`
	UseLegacyEpisodeCard              bool   `gorm:"column:use_legacy_episode_card" json:"useLegacyEpisodeCard"` // DEPRECATED
	DisableCarouselAutoScroll         bool   `gorm:"column:disable_carousel_auto_scroll" json:"disableCarouselAutoScroll"`

	// v2.6+
	MediaPageBannerType        string `gorm:"column:media_page_banner_type" json:"mediaPageBannerType"`
	MediaPageBannerSize        string `gorm:"column:media_page_banner_size" json:"mediaPageBannerSize"`
	MediaPageBannerInfoBoxSize string `gorm:"column:media_page_banner_info_box_size" json:"mediaPageBannerInfoBoxSize"`

	// v2.7+
	ShowEpisodeCardAnimeInfo             bool   `gorm:"column:show_episode_card_anime_info" json:"showEpisodeCardAnimeInfo"`
	ContinueWatchingDefaultSorting       string `gorm:"column:continue_watching_default_sorting" json:"continueWatchingDefaultSorting"`
	AnimeLibraryCollectionDefaultSorting string `gorm:"column:anime_library_collection_default_sorting" json:"animeLibraryCollectionDefaultSorting"`
	MangaLibraryCollectionDefaultSorting string `gorm:"column:manga_library_collection_default_sorting" json:"mangaLibraryCollectionDefaultSorting"`
	ShowAnimeUnwatchedCount              bool   `gorm:"column:show_anime_unwatched_count" json:"showAnimeUnwatchedCount"`
	ShowMangaUnreadCount                 bool   `gorm:"column:show_manga_unread_count" json:"showMangaUnreadCount"`

	// v2.8+
	HideEpisodeCardDescription        bool   `gorm:"column:hide_episode_card_description" json:"hideEpisodeCardDescription"`
	HideDownloadedEpisodeCardFilename bool   `gorm:"column:hide_downloaded_episode_card_filename" json:"hideDownloadedEpisodeCardFilename"`
	CustomCSS                         string `gorm:"column:custom_css" json:"customCSS"`
	MobileCustomCSS                   string `gorm:"column:mobile_custom_css" json:"mobileCustomCSS"`

	// v2.9+
	UnpinnedMenuItems StringSlice `gorm:"column:unpinned_menu_items;type:text" json:"unpinnedMenuItems"`

	// v3+
	HomeItems []byte `gorm:"column:home_items;type:text" json:"homeItems"`
	// v3.5+
	EnableBlurringEffects bool `gorm:"column:enable_blurring_effects" json:"enableBlurringEffects"`
	// v3.7+
	HideAnimeSpoilers               bool `gorm:"column:hide_anime_spoilers" json:"hideAnimeSpoilers"`
	HideAnimeSpoilerThumbnails      bool `gorm:"column:hide_anime_spoiler_thumbnails" json:"hideAnimeSpoilerThumbnails"`
	HideAnimeSpoilerTitles          bool `gorm:"column:hide_anime_spoiler_titles" json:"hideAnimeSpoilerTitles"`
	HideAnimeSpoilerDescriptions    bool `gorm:"column:hide_anime_spoiler_descriptions" json:"hideAnimeSpoilerDescriptions"`
	HideAnimeSpoilerSkipNextEpisode bool `gorm:"column:hide_anime_spoiler_skip_next_episode" json:"hideAnimeSpoilerSkipNextEpisode"`
}

type HomeItem struct {
	ID            string      `json:"id"`
	Type          string      `json:"type"`
	Options       interface{} `json:"options,omitempty"` // options chosen by the user
	SchemaVersion int         `json:"schemaVersion"`     // checks if it's still valid on the client
}

// +---------------------+
// |      Playlist       |
// +---------------------+

// PlaylistEntry legacy playlists
// DEPRECATED
type PlaylistEntry struct {
	BaseModel
	Name  string `gorm:"column:name" json:"name"`
	Value []byte `gorm:"column:value" json:"value"`
}

type Playlist struct {
	BaseModel
	Name  string `gorm:"column:name" json:"name"`
	Value []byte `gorm:"column:value" json:"value"`
}

// +------------------------+
// | Chapter Download Queue |
// +------------------------+

type ChapterDownloadQueueItem struct {
	BaseModel
	Provider      string `gorm:"column:provider" json:"provider"`
	MediaID       int    `gorm:"column:media_id" json:"mediaId"`
	ChapterID     string `gorm:"column:chapter_id" json:"chapterId"`
	ChapterNumber string `gorm:"column:chapter_number" json:"chapterNumber"`
	PageData      []byte `gorm:"column:page_data" json:"pageData"` // Contains map of page index to page details
	Status        string `gorm:"column:status" json:"status"`
}

// +---------------------+
// |     MediaStream     |
// +---------------------+

type MediastreamSettings struct {
	BaseModel
	// DEVNOTE: Should really be "Enabled"
	TranscodeEnabled              bool   `gorm:"column:transcode_enabled" json:"transcodeEnabled"`
	TranscodeHwAccel              string `gorm:"column:transcode_hw_accel" json:"transcodeHwAccel"`
	TranscodeThreads              int    `gorm:"column:transcode_threads" json:"transcodeThreads"`
	TranscodePreset               string `gorm:"column:transcode_preset" json:"transcodePreset"`
	DisableAutoSwitchToDirectPlay bool   `gorm:"column:disable_auto_switch_to_direct_play" json:"disableAutoSwitchToDirectPlay"`
	DirectPlayOnly                bool   `gorm:"column:direct_play_only" json:"directPlayOnly"`
	PreTranscodeEnabled           bool   `gorm:"column:pre_transcode_enabled" json:"preTranscodeEnabled"`
	PreTranscodeLibraryDir        string `gorm:"column:pre_transcode_library_dir" json:"preTranscodeLibraryDir"`
	FfmpegPath                    string `gorm:"column:ffmpeg_path" json:"ffmpegPath"`
	FfprobePath                   string `gorm:"column:ffprobe_path" json:"ffprobePath"`
	// v2.2+
	TranscodeHwAccelCustomSettings string `gorm:"column:transcode_hw_accel_custom_settings" json:"transcodeHwAccelCustomSettings"`

	//TranscodeTempDir              string `gorm:"column:transcode_temp_dir" json:"transcodeTempDir"` // DEPRECATED
}

// +---------------------+
// |    TorrentStream    |
// +---------------------+

type TorrentstreamSettings struct {
	BaseModel
	Enabled             bool   `gorm:"column:enabled" json:"enabled"`
	AutoSelect          bool   `gorm:"column:auto_select" json:"autoSelect"`
	PreferredResolution string `gorm:"column:preferred_resolution" json:"preferredResolution"`
	DisableIPV6         bool   `gorm:"column:disable_ipv6" json:"disableIPV6"`
	DownloadDir         string `gorm:"column:download_dir" json:"downloadDir"`
	AddToLibrary        bool   `gorm:"column:add_to_library" json:"addToLibrary"`
	TorrentClientHost   string `gorm:"column:torrent_client_host" json:"torrentClientHost"`
	TorrentClientPort   int    `gorm:"column:torrent_client_port" json:"torrentClientPort"`
	StreamingServerHost string `gorm:"column:streaming_server_host" json:"streamingServerHost"`
	StreamingServerPort int    `gorm:"column:streaming_server_port" json:"streamingServerPort"`
	//FallbackToTorrentStreamingView bool   `gorm:"column:fallback_to_torrent_streaming_view" json:"fallbackToTorrentStreamingView"` // DEPRECATED
	IncludeInLibrary bool `gorm:"column:include_in_library" json:"includeInLibrary"`
	// v2.6+
	StreamUrlAddress string `gorm:"column:stream_url_address" json:"streamUrlAddress"`
	// v2.7+
	SlowSeeding bool `gorm:"column:slow_seeding" json:"slowSeeding"`
	// v3+
	PreloadNextStream         bool `gorm:"column:preload_next_stream" json:"preloadNextStream"`
	DisableAcceleratedStartup bool `gorm:"column:disable_accelerated_startup" json:"disableAcceleratedStartup"`
}

// TorrentstreamHistory used by both torrent streaming and debrid streaming to store the last selected batch that was used for each media.
type TorrentstreamHistory struct {
	BaseModel
	MediaId           int    `gorm:"column:media_id" json:"mediaId"`
	Torrent           []byte `gorm:"column:torrent" json:"torrent"`
	BatchEpisodeFiles []byte `gorm:"column:batch_episode_files" json:"batchEpisodeFiles"`
}

// +---------------------+
// |        Filler       |
// +---------------------+

type MediaFiller struct {
	BaseModel
	Provider      string    `gorm:"column:provider" json:"provider"`
	Slug          string    `gorm:"column:slug" json:"slug"`
	MediaID       int       `gorm:"column:media_id" json:"mediaId"`
	LastFetchedAt time.Time `gorm:"column:last_fetched_at" json:"lastFetchedAt"`
	Data          []byte    `gorm:"column:data" json:"data"`
}

// +---------------------+
// |        Manga        |
// +---------------------+

type MangaMapping struct {
	BaseModel
	Provider string `gorm:"column:provider" json:"provider"`
	MediaID  int    `gorm:"column:media_id" json:"mediaId"`
	MangaID  string `gorm:"column:manga_id" json:"mangaId"` // ID from search result, used to fetch chapters
}

type MangaChapterContainer struct {
	BaseModel
	Provider  string `gorm:"column:provider" json:"provider"`
	MediaID   int    `gorm:"column:media_id" json:"mediaId"`
	ChapterID string `gorm:"column:chapter_id" json:"chapterId"`
	Data      []byte `gorm:"column:data" json:"data"`
}

// +---------------------+
// |  Online streaming   |
// +---------------------+

type OnlinestreamMapping struct {
	BaseModel
	Provider string `gorm:"column:provider" json:"provider"`
	MediaID  int    `gorm:"column:media_id" json:"mediaId"`
	AnimeID  string `gorm:"column:anime_id" json:"anime_id"` // ID from search result, used to fetch episodes
}

// +---------------------+
// |       Debrid        |
// +---------------------+

type DebridSettings struct {
	BaseModel
	Enabled  bool   `gorm:"column:enabled" json:"enabled"`
	Provider string `gorm:"column:provider" json:"provider"`
	ApiKey   string `gorm:"column:api_key" json:"apiKey"`
	//FallbackToDebridStreamingView bool   `gorm:"column:fallback_to_debrid_streaming_view" json:"fallbackToDebridStreamingView"` // DEPRECATED
	IncludeDebridStreamInLibrary bool   `gorm:"column:include_debrid_stream_in_library" json:"includeDebridStreamInLibrary"`
	StreamAutoSelect             bool   `gorm:"column:stream_auto_select" json:"streamAutoSelect"`
	StreamPreferredResolution    string `gorm:"column:stream_preferred_resolution" json:"streamPreferredResolution"`
}

type DummyDebridSettings struct {
	BaseModel
	Enabled                 bool             `gorm:"column:enabled" json:"enabled"`
	ProfileName             string           `gorm:"column:profile_name" json:"profileName"`
	FallbackFilePath        string           `gorm:"column:fallback_file_path" json:"fallbackFilePath"`
	Files                   DummyDebridFiles `gorm:"column:files;type:text" json:"files"`
	Cached                  bool             `gorm:"column:cached" json:"cached"`
	ReadyDelayMs            int              `gorm:"column:ready_delay_ms" json:"readyDelayMs"`
	ProgressIntervalMs      int              `gorm:"column:progress_interval_ms" json:"progressIntervalMs"`
	FirstByteDelayMs        int              `gorm:"column:first_byte_delay_ms" json:"firstByteDelayMs"`
	BandwidthBytesPerSecond int64            `gorm:"column:bandwidth_bytes_per_second" json:"bandwidthBytesPerSecond"`
	ChunkSize               int              `gorm:"column:chunk_size" json:"chunkSize"`
	JitterMs                int              `gorm:"column:jitter_ms" json:"jitterMs"`
}

type DummyDebridFile struct {
	ID            string `json:"id"`
	Path          string `json:"path"`
	Name          string `json:"name"`
	EpisodeNumber int    `json:"episodeNumber"`
	LocalFilePath string `json:"localFilePath"`
	Size          int64  `json:"size,omitempty"`
}

type DummyDebridFiles []DummyDebridFile

func (o *DummyDebridFiles) Scan(src interface{}) error {
	if src == nil {
		*o = nil
		return nil
	}

	var raw []byte
	switch v := src.(type) {
	case []byte:
		raw = v
	case string:
		raw = []byte(v)
	default:
		return errors.New("src value cannot cast to JSON")
	}

	if len(raw) == 0 {
		*o = nil
		return nil
	}

	return json.Unmarshal(raw, o)
}

func (o DummyDebridFiles) Value() (driver.Value, error) {
	if len(o) == 0 {
		return "[]", nil
	}
	bytes, err := json.Marshal(o)
	if err != nil {
		return nil, err
	}
	return string(bytes), nil
}

type DebridTorrentItem struct {
	BaseModel
	TorrentItemID string `gorm:"column:torrent_item_id" json:"torrentItemId"`
	Destination   string `gorm:"column:destination" json:"destination"`
	Provider      string `gorm:"column:provider" json:"provider"`
	MediaId       int    `gorm:"column:media_id" json:"mediaId"`
}

// DebridTransferHash persists the info hash a debrid provider transfer was created from.
// Some providers (e.g. Premiumize) never expose a transfer's info hash via their own API,
// so this is the only way to recover the hash <-> transfer id mapping across restarts.
type DebridTransferHash struct {
	BaseModel
	Provider   string `gorm:"column:provider;uniqueIndex:idx_debrid_transfer_hash" json:"provider"`
	TransferID string `gorm:"column:transfer_id;uniqueIndex:idx_debrid_transfer_hash" json:"transferId"`
	Hash       string `gorm:"column:hash;index" json:"hash"`
}

// +---------------------+
// |       Plugin        |
// +---------------------+

type PluginData struct {
	BaseModel
	PluginID string `gorm:"column:plugin_id;index" json:"pluginId"`
	Data     []byte `gorm:"column:data" json:"data"`
}

// +---------------------+
// |    Custom Source    |
// +---------------------+

// CustomSourceCollection is parallel to the AniList collection, it stores custom source media.
type CustomSourceCollection struct {
	BaseModel
	ExtensionId string `gorm:"column:extension_id;index" json:"extensionId"`
	Type        string `gorm:"column:type" json:"type"`   // "anime" or "manga"
	Value       []byte `gorm:"column:value" json:"value"` // Marshalled struct
}

type CustomSourceIdentifier struct {
	BaseModel
	ExtensionId string `gorm:"column:extension_id;index" json:"extensionId"`
	Value       int    `gorm:"column:value;index" json:"value"`
}

// +---------------------+
// |      Metadata       |
// +---------------------+

type MediaMetadataParent struct {
	BaseModel
	MediaId       int `gorm:"column:media_id;index" json:"mediaId"`
	ParentId      int `gorm:"column:parent_id;index" json:"parentId"`
	SpecialOffset int `gorm:"column:special_offset" json:"specialOffset"`
}

///////////////////////////////////////////////////////////////////////////

type StringSlice []string

func (o *StringSlice) Scan(src interface{}) error {
	str, ok := src.(string)
	if !ok {
		return errors.New("src value cannot cast to string")
	}
	*o = strings.Split(str, ",")
	return nil
}
func (o StringSlice) Value() (driver.Value, error) {
	if len(o) == 0 {
		return nil, nil
	}
	return strings.Join(o, ","), nil
}
