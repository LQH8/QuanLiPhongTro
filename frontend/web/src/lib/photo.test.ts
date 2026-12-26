import { describe, expect, it } from "vitest";
import { PhotoUnreadableError, shrinkPhoto } from "./photo";

describe("shrinkPhoto", () => {
  it("never hands back the original file when the browser cannot re-encode it (EXIF/GPS would leak)", async () => {
    // jsdom has no image decoder: the same path a desktop browser takes for a HEIC photo
    const heic = new File([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], "IMG_0001.HEIC", { type: "" });
    await expect(shrinkPhoto(heic)).rejects.toBeInstanceOf(PhotoUnreadableError);
  });
});
