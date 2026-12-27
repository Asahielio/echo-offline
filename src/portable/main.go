package main

import (
	"embed"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"sync/atomic"
	"time"
)

//go:embed site/*
var resources embed.FS

func main() {
	const addr = "127.0.0.1:43627"
	const url = "http://" + addr + "/"
	listener, err := net.Listen("tcp4", addr)
	if err != nil {
		fmt.Println("Echo may already be running, or port 43627 is busy.")
		fmt.Println("Return to the existing Echo tab, or close its window and restart Echo.")
		time.Sleep(4 * time.Second)
		return
	}
	root, _ := fs.Sub(resources, "site")
	files := http.FileServer(http.FS(root))
	var last atomic.Int64
	last.Store(time.Now().Unix())
	server := http.Server{ReadHeaderTimeout: 4 * time.Second, IdleTimeout: 30 * time.Second, WriteTimeout: 90 * time.Second, MaxHeaderBytes: 16384}
	server.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != addr || r.Method != "GET" || (r.Header.Get("Origin") != "" && r.Header.Get("Origin") != "http://"+addr) {
			http.Error(w, "Forbidden", 403)
			return
		}
		if r.URL.Path == "/alive" {
			last.Store(time.Now().Unix())
			w.WriteHeader(204)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; object-src 'none'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
		if r.URL.Path == "/worker.js" {
			w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'")
		}
		if strings.HasSuffix(r.URL.Path, ".js") || strings.HasSuffix(r.URL.Path, ".mjs") {
			w.Header().Set("Content-Type", "application/javascript")
		}
		if strings.HasSuffix(r.URL.Path, ".wasm") {
			w.Header().Set("Content-Type", "application/wasm")
		}
		if strings.HasSuffix(r.URL.Path, ".json") {
			w.Header().Set("Content-Type", "application/json")
		}
		if strings.HasSuffix(r.URL.Path, ".wav") {
			w.Header().Set("Content-Type", "audio/wav")
		}
		if strings.HasSuffix(r.URL.Path, ".css") {
			w.Header().Set("Content-Type", "text/css")
		}
		files.ServeHTTP(w, r)
	})
	go func() {
		for range time.Tick(15 * time.Second) {
			if time.Now().Unix()-last.Load() > 180 {
				server.Close()
				return
			}
		}
	}()
	fmt.Println("Echo Offline 2.1.0-beta.5")
	fmt.Println("Keep this window open. If a tab does not appear, open this address in Edge or Chrome:")
	fmt.Println(url)
	if len(os.Args) == 1 {
		if runtime.GOOS == "windows" {
			exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url).Start()
		} else {
			if _, err := os.Stat("/Applications/Google Chrome.app"); err == nil {
				exec.Command("/usr/bin/open", "-a", "Google Chrome", url).Start()
			} else {
				exec.Command("/usr/bin/open", url).Start()
			}
		}
	}
	server.Serve(listener)
}
