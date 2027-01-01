package microsoft

import "testing"

func TestResolve(t *testing.T) {
	const url = "https://download.microsoft.com/download/1/a/b/abc-123/ServiceTags_Public_20270101.json"
	file, err := resolve([]byte(`<a href="` + url + `">`))
	if err != nil || file != url {
		t.Fatal(file, err)
	}
	for _, invalid := range []string{"https://example.org/ServiceTags_Public_20270101.json", "https://download.microsoft.com/download/abc/ServiceTags_China_20270101.json"} {
		if _, err := resolve([]byte(invalid)); err == nil {
			t.Fatal("unexpected download", invalid)
		}
	}
}
