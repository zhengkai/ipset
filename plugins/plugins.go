// Package plugins is the static list of enabled provider integrations.
package plugins

import (
	"github.com/zhengkai/ipset/internal/provider"
	"github.com/zhengkai/ipset/plugins/aws"
	"github.com/zhengkai/ipset/plugins/cloudflare"
	"github.com/zhengkai/ipset/plugins/google"
	"github.com/zhengkai/ipset/plugins/microsoft"
	"github.com/zhengkai/ipset/plugins/openai"
	"github.com/zhengkai/ipset/plugins/ris"
)

var Providers = []provider.Plugin{aws.Plugin, google.Plugin, cloudflare.Plugin, microsoft.Plugin, openai.Plugin, ris.Plugin}
