package main

import (
	"bytes"
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

//go:embed site/*
var resources embed.FS

// The desktop-only decoder reads a bounded PCM take from a pipe. It has no
// file-selection API, model download or persistent Python process.
//
//go:embed recheck.py
var reviewer string

type task struct {
	id     string
	cancel context.CancelFunc
	done   chan struct{}
}

var reviewSlot struct {
	sync.Mutex
	running *task
}

func reviewEnv() (string, string) {
	dir := os.Getenv("ECHO_REVIEW_ENV")
	if dir == "" {
		base, err := os.UserConfigDir()
		if err != nil {
			return "", ""
		}
		p := filepath.Join(base, "EchoEnglish", "Review", "venv.txt")
		fi, e := os.Lstat(p)
		if e != nil || !fi.Mode().IsRegular() || fi.Size() > 4096 {
			return "", ""
		}
		b, e := os.ReadFile(p)
		if e != nil {
			return "", ""
		}
		dir = strings.TrimSpace(string(b))
	}
	if !filepath.IsAbs(dir) || strings.ContainsAny(dir, "\x00\r\n") || (runtime.GOOS == "windows" && strings.HasPrefix(dir, `\\`)) {
		return "", ""
	}
	exe := filepath.Join(dir, "bin", "python")
	if runtime.GOOS == "windows" {
		exe = filepath.Join(dir, "Scripts", "python.exe")
	}
	for _, p := range []string{exe, filepath.Join(dir, "pyvenv.cfg")} {
		if s, e := os.Stat(p); e != nil || !s.Mode().IsRegular() {
			return "", ""
		}
	}
	return dir, exe
}
func localReview(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json")
	id := r.Header.Get("X-Echo-Review")
	if r.Method != "POST" || r.Header.Get("Origin") != "http://127.0.0.1:43627" || r.Header.Get("Content-Type") != "application/octet-stream" || len(id) != 32 || strings.Trim(id, "0123456789abcdef") != "" {
		w.WriteHeader(403)
		return
	}
	if r.URL.Path == "/review/stop" {
		reviewSlot.Lock()
		t := reviewSlot.running
		reviewSlot.Unlock()
		if t == nil || t.id != id {
			w.WriteHeader(404)
			return
		}
		t.cancel()
		select {
		case <-t.done:
			w.WriteHeader(204)
		case <-time.After(4 * time.Second):
			w.WriteHeader(504)
		}
		return
	}
	if r.ContentLength < 8000 || r.ContentLength > 480000 || r.ContentLength%2 != 0 {
		w.WriteHeader(413)
		return
	}
	dir, exe := reviewEnv()
	if exe == "" {
		w.WriteHeader(503)
		return
	}
	pcm, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 480000))
	if err != nil || int64(len(pcm)) != r.ContentLength {
		w.WriteHeader(400)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	t := &task{id, cancel, make(chan struct{})}
	reviewSlot.Lock()
	if reviewSlot.running != nil {
		reviewSlot.Unlock()
		cancel()
		w.WriteHeader(409)
		return
	}
	reviewSlot.running = t
	reviewSlot.Unlock()
	defer func() {
		cancel()
		reviewSlot.Lock()
		reviewSlot.running = nil
		close(t.done)
		reviewSlot.Unlock()
	}()
	cmd := exec.CommandContext(ctx, exe, "-IBS", "-c", reviewer, "--echo-pipe", dir)
	cmd.Dir = dir
	for _, key := range []string{"HOME", "USERPROFILE", "SystemRoot", "WINDIR", "TEMP", "TMP", "TMPDIR", "LOCALAPPDATA", "APPDATA"} {
		if val, ok := os.LookupEnv(key); ok {
			cmd.Env = append(cmd.Env, key+"="+val)
		}
	}
	cmd.Stdin = bytes.NewReader(pcm)
	cmd.WaitDelay = 2 * time.Second
	out, e := cmd.Output()
	switch ctx.Err() {
	case context.Canceled:
		w.WriteHeader(409)
		return
	case context.DeadlineExceeded:
		w.WriteHeader(504)
		return
	}
	if e != nil {
		if cmd.ProcessState != nil && cmd.ProcessState.ExitCode() == 3 {
			w.WriteHeader(503)
		} else {
			w.WriteHeader(500)
		}
		return
	}
	if len(out) > 32768 || !json.Valid(out) {
		w.WriteHeader(500)
		return
	}
	w.Write(out)
}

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
	server := http.Server{ReadHeaderTimeout: 4 * time.Second, ReadTimeout: 15 * time.Second, IdleTimeout: 30 * time.Second, WriteTimeout: 90 * time.Second, MaxHeaderBytes: 16384}
	server.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != addr || (r.Header.Get("Origin") != "" && r.Header.Get("Origin") != "http://"+addr) {
			http.Error(w, "Forbidden", 403)
			return
		}
		if r.URL.Path == "/review" || r.URL.Path == "/review/stop" {
			localReview(w, r)
			return
		}
		if r.Method != "GET" {
			w.WriteHeader(403)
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
	fmt.Println("Echo Offline 2.1.0-beta.6")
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
	reviewSlot.Lock()
	t := reviewSlot.running
	reviewSlot.Unlock()
	if t != nil {
		t.cancel()
		<-t.done
	}
}
