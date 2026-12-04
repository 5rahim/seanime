package limiter

import (
	"context"
	"testing"
	"time"
)

func TestLimiterWaitContext(t *testing.T) {
	l := NewLimiter(time.Hour, 1)

	if err := l.WaitContext(context.Background()); err != nil {
		t.Fatalf("first wait: %v", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Millisecond)
	defer cancel()

	if err := l.WaitContext(ctx); err == nil {
		t.Fatal("expected context deadline error")
	}
}
