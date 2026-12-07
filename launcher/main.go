// Starry Sea Notes — single-file portable launcher.
// The packaged Electron app is embedded as a zip; on first run it is extracted to
// %LOCALAPPDATA%\StarrySeaNotes\app-<hash> and then started. Later runs start instantly.
//
// Build (on Windows, after `npm run exe`):
//  1. zip the CONTENTS of release\win-unpacked into launcher\app.zip
//  2. cd launcher && go build -ldflags "-H=windowsgui -s -w" -o "..\release\Starry Sea Notes.exe"
//
// -H=windowsgui is required, otherwise a black console window opens next to the note.
package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)

//go:embed app.zip
var appZip []byte

const appExe = "Starry Sea Notes.exe"
const appTitle = "Starry Sea Notes"

func msgBox(title, text string) {
	user32 := syscall.NewLazyDLL("user32.dll")
	t, _ := syscall.UTF16PtrFromString(title)
	m, _ := syscall.UTF16PtrFromString(text)
	user32.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), 0x10)
}

func extract(dst string) error {
	r, err := zip.NewReader(bytes.NewReader(appZip), int64(len(appZip)))
	if err != nil {
		return err
	}
	for _, f := range r.File {
		p := filepath.Join(dst, filepath.FromSlash(f.Name))
		if !strings.HasPrefix(p, filepath.Clean(dst)+string(os.PathSeparator)) {
			continue
		}
		if f.FileInfo().IsDir() {
			os.MkdirAll(p, 0o755)
			continue
		}
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			return err
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		out, err := os.Create(p)
		if err != nil {
			rc.Close()
			return err
		}
		_, err = io.Copy(out, rc)
		rc.Close()
		out.Close()
		if err != nil {
			return err
		}
	}
	return nil
}

func main() {
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		base = os.TempDir()
	}
	root := filepath.Join(base, "StarrySeaNotes")
	sum := sha256.Sum256(appZip)
	ver := "app-" + hex.EncodeToString(sum[:])[:12]
	dir := filepath.Join(root, ver)
	exe := filepath.Join(dir, appExe)

	if _, err := os.Stat(filepath.Join(dir, ".ok")); err != nil {
		tmp := dir + ".tmp"
		os.RemoveAll(tmp)
		if err := extract(tmp); err != nil {
			msgBox(appTitle, "Không thể giải nén ứng dụng:\n"+err.Error())
			os.Exit(1)
		}
		os.WriteFile(filepath.Join(tmp, ".ok"), []byte(ver), 0o644)
		os.RemoveAll(dir)
		if err := os.Rename(tmp, dir); err != nil {
			msgBox(appTitle, "Không thể cài đặt ứng dụng:\n"+err.Error())
			os.Exit(1)
		}
		// remove older extracted versions
		if entries, err := os.ReadDir(root); err == nil {
			for _, e := range entries {
				if e.IsDir() && strings.HasPrefix(e.Name(), "app-") && e.Name() != ver {
					os.RemoveAll(filepath.Join(root, e.Name()))
				}
			}
		}
		// folder used by versions before the rename
		os.RemoveAll(filepath.Join(base, "NotesStarySea"))
	}

	cmd := exec.Command(exe, os.Args[1:]...)
	cmd.Dir = dir
	// Let the app register this launcher (stable path) for "start with Windows".
	if self, err := os.Executable(); err == nil {
		cmd.Env = append(os.Environ(), "STARRY_SEA_NOTES_LAUNCHER="+self)
	}
	if err := cmd.Start(); err != nil {
		msgBox(appTitle, "Không thể khởi động ứng dụng:\n"+err.Error())
		os.Exit(1)
	}
}
