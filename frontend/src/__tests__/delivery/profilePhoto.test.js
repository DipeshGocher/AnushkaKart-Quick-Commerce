import { profilePhotoProblem, PHOTO_MAX_BYTES } from "../../modules/delivery/utils/profilePhoto";

const file = (type, size = 1000) => ({ type, size });

describe("rider profile photo: which pictures are accepted", () => {
  it.each(["image/jpeg", "image/png", "image/webp"])("%s is fine", (type) => {
    expect(profilePhotoProblem(file(type))).toBe("");
  });

  it("anything that is not a picture is refused with a plain sentence", () => {
    for (const type of ["application/pdf", "text/plain", "image/gif", "image/svg+xml", "video/mp4", ""]) {
      expect(profilePhotoProblem(file(type))).toBe("Please choose a JPG, PNG or WebP picture.");
    }
  });

  it("a picture of exactly 5 MB is fine, one byte more is too big", () => {
    expect(profilePhotoProblem(file("image/jpeg", PHOTO_MAX_BYTES))).toBe("");
    expect(profilePhotoProblem(file("image/jpeg", PHOTO_MAX_BYTES + 1))).toBe("This picture is too big. Choose one under 5 MB.");
  });

  it("no file chosen is a problem, not a crash", () => {
    expect(profilePhotoProblem(undefined)).toBe("Please choose a picture.");
    expect(profilePhotoProblem(null)).toBe("Please choose a picture.");
  });

  it("the type check ignores upper case", () => {
    expect(profilePhotoProblem(file("IMAGE/JPEG"))).toBe("");
  });
});
