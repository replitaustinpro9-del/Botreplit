import { existsSync } from "node:fs";
import path from "node:path";

const projectRoots = [
  process.cwd(),
  path.resolve(process.cwd(), "artifacts/api-server"),
];

const findProjectFile = (relativePath: string) => {
  const candidate = projectRoots
    .map((root) => path.join(root, relativePath))
    .find((filePath) => existsSync(filePath));

  return candidate ?? path.join(projectRoots[0], relativePath);
};

export const zipGifPath = findProjectFile("src/discord/media/zip-dance.gif");
export const dancingGifPath = findProjectFile("src/assets/dancing-bot.gif");

export const hasMediaFile = (filePath: string) => existsSync(filePath);