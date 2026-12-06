/// <reference types="vite/client" />

declare module 'virtual:game-core-fingerprint' {
  /** Hash of crates/game-core + crates/game-wasm sources, computed by the Vite plugin. */
  export const fingerprint: string;
}
