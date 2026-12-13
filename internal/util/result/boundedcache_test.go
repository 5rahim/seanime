package result

import (
	"runtime"
	"testing"
	"time"
)

func TestBoundedCacheExpirationWithoutGoroutines(t *testing.T) {
	before := runtime.NumGoroutine()
	cache := NewBoundedCache[string, int](100)

	for i := 0; i < 50; i++ {
		cache.SetT(string(rune('a'+i%26))+string(rune('0'+i)), i, 20*time.Millisecond)
	}

	after := runtime.NumGoroutine()
	if after > before+2 {
		t.Fatalf("expected no per-entry timer goroutines, before=%d after=%d", before, after)
	}

	cache.SetT("short", 42, 20*time.Millisecond)
	if v, ok := cache.Get("short"); !ok || v != 42 {
		t.Fatalf("expected immediate cache hit, got ok=%v v=%d", ok, v)
	}
	if !cache.Has("short") {
		t.Fatalf("expected Has to return true before expiration")
	}

	time.Sleep(35 * time.Millisecond)

	if cache.Has("short") {
		t.Fatalf("expected Has to return false after expiration")
	}
	if _, ok := cache.Get("short"); ok {
		t.Fatalf("expected Get to return false after expiration")
	}
}
