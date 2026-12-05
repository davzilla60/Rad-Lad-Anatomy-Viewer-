export function classify(node: { source_object: string; source_collections: string[]; tissues: string[] }): { kind: string; system: string };
export function slug(s: string): string;
export function baseName(s: string): string;
export function aliasesFor(name: string): string[];
