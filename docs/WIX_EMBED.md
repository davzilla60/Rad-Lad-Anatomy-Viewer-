# Embedding in Wix

The viewer is a static site (Netlify) embedded in Wix with an HTML iframe element.

```html
<iframe src="https://<netlify-site>/?region=wrist&structure=scaphoid"
        style="width:100%;height:80vh;border:0" allow="fullscreen; clipboard-write"
        title="Rad-Lad 3D anatomy"></iframe>
```

## Messages (optional)

Set the allowed parent origins at build time: `VITE_EMBED_ORIGINS="https://www.example-radlad-site.com"`.
With no origins configured, no messages are sent or accepted.

- Viewer → parent: `{ type: "radlad:state", query: "?region=wrist&structure=scaphoid-bone", height }` after each navigation (use `height` for responsive sizing, `query` for parameter forwarding/back links).
- Parent → viewer: `{ type: "radlad:navigate", query: "?region=wrist&structure=lunate" }`. Only a query string is accepted; it is validated like any URL.

Also update `frame-ancestors` in `netlify.toml` to the real Wix domain before deploying.
Not yet tested inside Wix: this needs the Netlify deployment, which requires Rad-Lad's authorisation.
