package plugin_ui

import (
	"strings"
	"sync"
	"unsafe"

	"golang.org/x/net/html"
)

var (
	// Tags that can execute script, load remote executable content or navigate.
	dangerousTags = map[string]struct{}{
		"script": {}, "iframe": {}, "object": {}, "embed": {},
		"link": {}, "meta": {}, "base": {},
	}

	// Attributes whose value is a URL and may carry a javascript:/dangerous data: payload.
	urlAttributes = map[string]struct{}{
		"src": {}, "href": {}, "xlink:href": {}, "formaction": {}, "action": {},
		"data": {}, "poster": {}, "background": {}, "cite": {}, "srcset": {},
		"longdesc": {}, "ping": {}, "manifest": {},
	}

	dangerousProperties = map[string]struct{}{
		"innerhtml": {}, "outerhtml": {},
		"onclick": {}, "ondblclick": {}, "onmousedown": {}, "onmouseup": {},
		"onmouseover": {}, "onmousemove": {}, "onmouseout": {}, "onkeydown": {},
		"onkeyup": {}, "onkeypress": {}, "onload": {}, "onunload": {},
		"onabort": {}, "onerror": {}, "onresize": {}, "onscroll": {},
		"onblur": {}, "onchange": {}, "onfocus": {}, "onreset": {},
		"onselect": {}, "onsubmit": {}, "ondrag": {}, "ondragend": {},
		"ondragenter": {}, "ondragleave": {}, "ondragover": {}, "ondragstart": {},
		"ondrop": {},
	}
)

// bufferPool reuses byte slices for lowercasing
var bufferPool = sync.Pool{
	New: func() interface{} {
		return make([]byte, 0, 64)
	},
}

// unsafeString converts a byte slice to a string without allocation.
// DEVNOTE: The byte slice must not be modified while the string is in use.
func unsafeString(b []byte) string {
	return unsafe.String(unsafe.SliceData(b), len(b))
}

// toLowerBuffer writes the lowercase version of s into buf and returns buf.
// buf is grown if needed.
func toLowerBuffer(s string, buf []byte) []byte {
	// grow if needed
	if cap(buf) < len(s) {
		buf = make([]byte, 0, len(s))
	}
	buf = buf[:len(s)]

	for i := 0; i < len(s); i++ {
		c := s[i]
		if c >= 'A' && c <= 'Z' {
			c += 'a' - 'A'
		}
		buf[i] = c
	}
	return buf
}

// isDangerousAttribute checks if an attribute name can execute script.
// Every event handler (on*) is rejected by prefix, which avoids maintaining a
// denylist that new DOM events can slip past. srcdoc embeds a full document.
func isDangerousAttribute(name string) bool {
	lower := strings.ToLower(name)
	return strings.HasPrefix(lower, "on") || lower == "srcdoc"
}

// isDangerousProperty checks if a property name is dangerous
func isDangerousProperty(name string) bool {
	if _, ok := dangerousProperties[name]; ok {
		return true
	}

	// fast fail: no uppercase
	hasUpper := false
	for i := 0; i < len(name); i++ {
		if name[i] >= 'A' && name[i] <= 'Z' {
			hasUpper = true
			break
		}
	}
	if !hasUpper {
		return false
	}

	// lower using pool + unsafe lookup
	bufPtr := bufferPool.Get().([]byte)
	defer bufferPool.Put(bufPtr)

	lowerBuf := toLowerBuffer(name, bufPtr)
	_, ok := dangerousProperties[unsafeString(lowerBuf)]
	return ok
}

// containsDangerousHTML reports whether the fragment contains anything that can
// execute script. It parses with the HTML5 tokenizer so attribute names are
// normalized (whitespace before '=' and mixed case cannot slip past), then
// rejects script-capable tags, all on* handlers, srcdoc and dangerous URLs.
// shortcut: check-only, not re-serialization; add a CSP/DOMPurify for mXSS defense.
func containsDangerousHTML(fragment string) bool {
	if len(fragment) == 0 {
		return false
	}

	z := html.NewTokenizer(strings.NewReader(fragment))
	for {
		switch tt := z.Next(); tt {
		case html.ErrorToken:
			return false
		case html.StartTagToken, html.SelfClosingTagToken, html.EndTagToken:
			name, hasAttr := z.TagName()
			if tt != html.EndTagToken {
				if _, ok := dangerousTags[strings.ToLower(string(name))]; ok {
					return true
				}
			}
			for hasAttr {
				var key, val []byte
				key, val, hasAttr = z.TagAttr()
				if isDangerousAttribute(string(key)) || isDangerousAttributeValue(string(key), string(val)) {
					return true
				}
			}
		}
	}
}

// isDangerousAttributeValue checks URL-bearing attributes for script or active
// content. Browsers ignore ASCII whitespace/control characters inside a scheme,
// so they are stripped before checking (e.g. "java\nscript:").
func isDangerousAttributeValue(name, value string) bool {
	if len(value) == 0 {
		return false
	}

	if _, ok := urlAttributes[strings.ToLower(name)]; !ok {
		return false
	}

	cleaned := make([]byte, 0, len(value))
	for i := 0; i < len(value); i++ {
		c := value[i]
		if c <= ' ' || c == 0x7f {
			continue
		}
		if c >= 'A' && c <= 'Z' {
			c += 'a' - 'A'
		}
		cleaned = append(cleaned, c)
	}
	s := string(cleaned)

	if strings.Contains(s, "javascript:") || strings.Contains(s, "vbscript:") {
		return true
	}

	if strings.HasPrefix(s, "data:") {
		return strings.Contains(s, "text/html") || strings.Contains(s, "image/svg")
	}

	return false
}

// containsDangerousCSS checks if CSS contains dangerous expressions
func containsDangerousCSS(css string) bool {
	if len(css) == 0 {
		return false
	}

	bufPtr := bufferPool.Get().([]byte)
	defer bufferPool.Put(bufPtr)

	lowerBuf := toLowerBuffer(css, bufPtr)
	lowerCSS := unsafeString(lowerBuf)

	if strings.Contains(lowerCSS, "javascript:") {
		return true
	}
	if strings.Contains(lowerCSS, "expression(") {
		return true
	}
	if strings.Contains(lowerCSS, "-moz-binding") {
		return true
	}
	return false
}
