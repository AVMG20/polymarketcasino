package httpapi

import (
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path"
	"strings"
)

// pages serves the built client: files as they are, and index.html for every
// route of the single-page app. In dev it hands everything to the Nuxt dev server
// instead (hot reload included).
func (s *server) pages() http.Handler {
	if s.app.Config.DevProxy != "" {
		target, err := url.Parse(s.app.Config.DevProxy)
		if err != nil {
			panic("PNX_DEV_PROXY: " + err.Error())
		}
		return &httputil.ReverseProxy{Rewrite: func(p *httputil.ProxyRequest) {
			p.SetURL(target)
			p.Out.Host = p.In.Host
		}, ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			if r.Context().Err() == nil {
				w.Header().Set("Refresh", "1")
				http.Error(w, "Waiting for the Nuxt dev server: "+err.Error(), http.StatusBadGateway)
			}
		}}
	}
	files := http.Dir(s.app.Config.PublicDir)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		name := path.Clean("/" + r.URL.Path)
		hashed := strings.HasPrefix(name, "/_nuxt/")
		if serveFile(w, r, files, name, func() {
			if hashed && !strings.HasPrefix(name, "/_nuxt/builds/latest") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
		}) {
			return
		}
		// A missing asset is a 404, never the page: an old tab asking for a chunk of
		// the previous build must see that it is gone.
		if hashed || path.Ext(name) != "" {
			http.NotFound(w, r)
			return
		}
		if !serveFile(w, r, files, "/index.html", func() { w.Header().Set("Cache-Control", "no-cache") }) {
			http.Error(w, "The client is not built (bun run build)", http.StatusServiceUnavailable)
		}
	})
}

// encodings are the compressed copies the build puts next to a file, best first.
var encodings = []struct{ name, suffix string }{{"br", ".br"}, {"gzip", ".gz"}}

// serveFile sends a file with its type, range and modified handling, compressed when
// the build left a copy the browser takes; false when there is no such file.
func serveFile(w http.ResponseWriter, r *http.Request, files http.FileSystem, name string, before func()) bool {
	f, info := openFile(files, name)
	if f == nil {
		return false
	}
	defer func() { f.Close() }()
	before()
	accepted := r.Header.Get("Accept-Encoding")
	for _, encoding := range encodings {
		packed, _ := openFile(files, name+encoding.suffix)
		if packed == nil {
			continue
		}
		w.Header().Set("Vary", "Accept-Encoding")
		if !strings.Contains(accepted, encoding.name) {
			packed.Close()
			continue
		}
		f.Close()
		f = packed
		w.Header().Set("Content-Encoding", encoding.name)
		break
	}
	http.ServeContent(w, r, info.Name(), info.ModTime(), f)
	return true
}

func openFile(files http.FileSystem, name string) (http.File, os.FileInfo) {
	f, err := files.Open(name)
	if err != nil {
		return nil, nil
	}
	info, err := f.Stat()
	if err != nil || info.IsDir() {
		f.Close()
		return nil, nil
	}
	return f, info
}
