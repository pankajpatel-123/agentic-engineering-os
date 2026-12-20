package main

import (
	"context"
	"net/http"
	"os"
	"time"
)

func main() {
	if len(os.Args) != 2 {
		os.Exit(2)
	}
	client := http.Client{
		Timeout: 4 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	req, err := http.NewRequestWithContext(context.Background(), http.MethodGet, "http://127.0.0.1:"+os.Args[1], nil)
	if err != nil {
		os.Exit(2)
	}
	resp, err := client.Do(req)
	if err != nil {
		os.Exit(1)
	}
	if err := resp.Body.Close(); err != nil || resp.StatusCode != http.StatusOK {
		os.Exit(1)
	}
}
