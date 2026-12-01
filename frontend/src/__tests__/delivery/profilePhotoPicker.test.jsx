import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ProfilePhotoPicker from "../../modules/delivery/components/ProfilePhotoPicker";
import RiderAvatar from "../../modules/delivery/components/RiderAvatar";

const html = (props) => renderToStaticMarkup(<ProfilePhotoPicker onPick={() => {}} {...props} />);

describe("rider Personal Details picture: the camera only appears after Edit", () => {
  it("not editing: the picture is shown, with no camera and no file chooser", () => {
    const out = html({ src: "https://x.test/me.jpg", isEditing: false });
    expect(out).toContain("https://x.test/me.jpg");
    expect(out).not.toContain("change-photo-button");
    expect(out).not.toContain("photo-input");
    expect(out).not.toContain("type=\"file\"");
    expect(out).not.toContain("Tap the camera");
  });

  it("editing: the camera and a file chooser (pictures only) appear, with a hint", () => {
    const out = html({ src: "https://x.test/me.jpg", isEditing: true });
    expect(out).toContain("change-photo-button");
    expect(out).toContain("Change profile photo");
    expect(out).toContain("type=\"file\"");
    expect(out).toContain("accept=\"image/jpeg,image/png,image/webp\"");
    expect(out).toContain("Tap the camera to choose a picture from your phone.");
  });

  it("editing with a new picture chosen: the hint says to press Save", () => {
    const out = html({ src: "blob:preview", isEditing: true, hasNewPhoto: true });
    expect(out).toContain("blob:preview");
    expect(out).toContain("Press Save to keep it.");
  });

  it("while saving the camera is switched off", () => {
    const out = html({ src: "https://x.test/me.jpg", isEditing: true, disabled: true });
    expect(out).toMatch(/<button[^>]*disabled/);
  });

  it("no picture yet: a plain person icon, never a broken-image tag (the old placeholder file does not exist)", () => {
    const out = html({ src: "", isEditing: false });
    expect(out).toContain("rider-avatar-fallback");
    expect(out).not.toContain("<img");
    expect(out).not.toContain("placeholder-avatar");
  });
});

describe("RiderAvatar", () => {
  it("shows the picture when there is one", () => {
    const out = renderToStaticMarkup(<RiderAvatar src="https://x.test/a.jpg" alt="Me" className="c" />);
    expect(out).toContain("<img");
    expect(out).toContain("https://x.test/a.jpg");
  });
  it("shows the icon when there is none", () => {
    expect(renderToStaticMarkup(<RiderAvatar src={undefined} />)).toContain("rider-avatar-fallback");
  });
});
