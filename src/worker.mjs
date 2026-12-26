import { readScore } from "./score.mjs";
import { readTab } from "./texttab.mjs";
self.onmessage = ({ data: { bytes, name } }) => {
  try {
    const score = /\.(txt|tab)$/i.test(name)
      ? readTab(new TextDecoder().decode(bytes), name)
      : readScore(bytes, name);
    self.postMessage({ score });
  } catch (e) {
    self.postMessage({
      error:
        "Impossible de lire cette partition. " +
        String(e.message || "Vérifie le format du fichier.").slice(0, 150),
    });
  }
};
