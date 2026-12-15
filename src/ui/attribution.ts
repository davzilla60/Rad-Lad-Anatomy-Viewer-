// "Sources, Attribution and Licensing" panel (spec 8.2), generated from data/asset-manifest.json.
import type { DataStore } from "../core/data-store";
import type { ManifestAsset } from "../core/types";
import { h } from "./dom";

function assetBlock(a: ManifestAsset) {
  return h("li", { class: "attr-item" },
    h("strong", {}, a.title),
    h("div", {}, `Author: ${a.author}`),
    a.copyright_notice ? h("div", {}, a.copyright_notice) : null,
    a.required_attribution ? h("div", {}, `Attribution: ${a.required_attribution}`) : null,
    h("div", {}, "Licence: ",
      a.licence_url ? h("a", { href: a.licence_url, target: "_blank", rel: "noopener" }, a.licence) : a.licence),
    a.source_url ? h("div", {}, "Source: ", h("a", { href: a.source_url, target: "_blank", rel: "noopener" }, a.source_url)) : null,
    a.version ? h("div", {}, `Version: ${a.version}`) : null,
    a.modifications?.length ? h("div", {}, "Rad-Lad modifications: ", h("ul", {}, a.modifications.map((m) => h("li", {}, m)))) : null,
    h("div", { class: "muted" }, `Verification: ${a.verification.status}${a.verification.reviewer ? ` (${a.verification.reviewer}, ${a.verification.date})` : ""}`),
  );
}

export function attributionPanel(data: DataStore, assetIds: string[]): HTMLElement {
  const assets = data.assetClosure(assetIds).filter((a) => a.role !== "excluded");
  return h("details", { class: "attribution" },
    h("summary", {}, "Sources, Attribution and Licensing"),
    h("ul", {}, assets.map(assetBlock)),
    h("p", {}, h("a", { href: "?page=credits" }, "Full credits and licences")),
  );
}

export function creditsPage(data: DataStore): HTMLElement {
  const all = [...data.manifest.values()];
  const used = all.filter((a) => a.distributed || a.role === "source" || a.role === "upstream-source");
  const excluded = all.filter((a) => a.role === "excluded");
  return h("article", { class: "credits" },
    h("h1", {}, "Credits, sources and licences"),
    h("p", {}, "The Rad-Lad Anatomy Engine incorporates third-party anatomical models and software. Each item is listed with its author, licence and the changes Rad-Lad made. 3D models derived from Z-Anatomy remain under CC BY-SA 4.0; the petrous temporal bone model, derived from the OpenEar library, is under CC BY 4.0. Rad-Lad's own code is licensed separately (see LICENSE)."),
    h("h2", {}, "Incorporated and upstream sources"),
    h("ul", {}, used.map(assetBlock)),
    h("h2", {}, "Original Z-Anatomy contributors"),
    h("p", {}, "Kousaku Okubo (original model ‘BodyParts3D’); Gauthier Kervyn (design, 3D, anatomy); Marcin Zielinski (Blender add-on); Lluis Vinent (Unity development); Ana Teresa Bigio, Carlos Torres Villar, Paola Perin, Daniele Cossellu, Elisa Vivado, Jadwiga Palosz and Shariar Ahmadpour (translations)."),
    h("h2", {}, "Excluded material"),
    h("p", {}, "These parts of the source collection are not used because their terms do not permit Rad-Lad's intended use, or have not been verified:"),
    h("ul", {}, excluded.map((a) => h("li", {}, `${a.title} – ${a.licence} – ${a.verification.notes ?? ""}`))),
    h("p", {}, h("a", { href: "./licenses/z-anatomy/License.txt", target: "_blank" }, "Z-Anatomy License.txt"), " · ",
      h("a", { href: "./licenses/three.js-LICENSE.txt", target: "_blank" }, "three.js licence")),
    h("p", {}, h("a", { href: "./" }, "← Back to the anatomy hub")),
  );
}
