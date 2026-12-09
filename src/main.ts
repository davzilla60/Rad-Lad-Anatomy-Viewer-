import "./styles.css";
import { App } from "./app";

const app = new App();
if (import.meta.env.DEV) (window as unknown as { radlad: App }).radlad = app; // debugging/tests only
app.start();

// Viewing-mode switch (3D / CT / MRI). CT and MRI are draft cases served only by the dev server, so the switch is
// dev-only for now and builds leave it out entirely.
if (import.meta.env.DEV) {
  void Promise.all([import("./ui/mode-switch"), import("./core/url-state")]).then(([{ modeSwitch, regionImaging }, { parseUrlState }]) => {
    app.setImaging((region) => regionImaging(region));
    const sw = modeSwitch("3d", () => {
      const { state } = parseUrlState(location.search);
      return { region: state.region, structure: state.structure, side: state.side, lock: state.lock };
    });
    document.querySelector(".topbar .brand")?.after(sw);
    for (const ev of ["radlad:url", "popstate"]) window.addEventListener(ev, () => sw.refresh());
  });
}
