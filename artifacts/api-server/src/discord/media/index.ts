import { existsSync } from "node:fs";
import path from "node:path";

const projectRoots = [
  process.cwd(),
  path.resolve(process.cwd(), "artifacts/api-server"),
];

const findProjectFile = (relativePath: string): string => {
  const candidate = projectRoots
    .map((root) => path.join(root, relativePath))
    .find((filePath) => existsSync(filePath));
  return candidate ?? path.join(projectRoots[0], relativePath);
};

/** Ruta al GIF de Bob Esponja bailando (comando /zip). */
export const zipGifPath = findProjectFile("src/discord/media/zip-dance.gif");

/** Comprueba si un archivo multimedia existe en disco. */
export const hasMediaFile = (filePath: string): boolean => existsSync(filePath);
