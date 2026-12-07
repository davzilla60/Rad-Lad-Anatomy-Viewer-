# Embedding in Wix

The viewer is a static site (Netlify) embedded in Wix with an HTML iframe element.

```html
<iframe src="https://<netlify-site>/?region=wrist&structure=scaphoid&lock=1"
        style="width:100%;height:80vh;border:0" allow="fullscreen; clipboard-write"
        title="Rad-Lad 3D anatomy"></iframe>
```

## One region per page (`lock=1`)

The whole body is one site; each page on the Rad-Lad site embeds its own region by changing the link.
Add `lock=1` to keep the embed inside that region:

| Wix page | iframe `src` |
| --- | --- |
| Shoulder | `https://<netlify-site>/?region=shoulder&lock=1` |
| Wrist | `https://<netlify-site>/?region=wrist&lock=1` |
| Lumbar spine (once available) | `https://<netlify-site>/?region=lumbar-spine&lock=1` |

- **Starting point:** you can add `&structure=…`, `&side=…`, `&view=…` or `&system=…` to choose what the embed opens
  on.
- **What the lock does:**
  - The breadcrumb has no "Body" link.
  - The Rad-Lad logo and every hub link open the region again instead of the whole body.
  - Search lists only structures in the region.
  - Links to other regions, and parent `radlad:navigate` messages, are kept inside the region.
  - The credits page stays reachable, because it carries the licence notices.
  - Copy link keeps `lock=1`.
- **Other views:** the 3D, X-ray, CT and MRI switch keeps `lock=1`. Its logo link returns to the region in 3D, not
  to the whole body. The switch is development only for now.
- **Bad links:** `lock=1` without a region, or with a region that is not available yet, is ignored with a notice, and
  the whole body opens.
- **Status:** the region ids are listed in `data/regions/regions.json`. A region's link starts working as soon as that
  region is available, with no change to the other pages.

## Messages (optional)

Set the allowed parent origins at build time: `VITE_EMBED_ORIGINS="https://www.example-radlad-site.com"`.
With no origins configured, no messages are sent or accepted.

- Viewer → parent: `{ type: "radlad:state", query: "?region=wrist&structure=scaphoid-bone", height }` after each navigation (use `height` for responsive sizing, `query` for parameter forwarding/back links).
- Parent → viewer: `{ type: "radlad:navigate", query: "?region=wrist&structure=lunate" }`. Only a query string is accepted; it is validated like any URL.

Also update `frame-ancestors` in `netlify.toml` to the real Wix domain before deploying.
Not yet tested inside Wix: this needs the Netlify deployment, which requires Rad-Lad's authorisation.
