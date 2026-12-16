import { describe, expect, it } from "vitest";
import { OWNER_ID, newProfileId, profileIdOk, scopedKey } from "../core/profiles";
import { chromeProfilesFor } from "../core/readingList";

describe("profiles", () => {
  it("keeps the owner's keys and shared collections unprefixed", () => {
    expect(scopedKey("tasks", OWNER_ID)).toBe("tasks");
    expect(scopedKey("tasks", "TQ")).toBe("TQ__tasks");
    expect(scopedKey("apps", "TQ")).toBe("apps");
    expect(scopedKey("profiles", "TQ")).toBe("profiles");
    // Backend keys must match ^[a-zA-Z][a-zA-Z0-9_-]{0,63}$
    expect(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(scopedKey("readingMeta", "TQ"))).toBe(true);
  });
  it("makes short unique ids", () => {
    expect(newProfileId("Tiffany Quinones", ["CQ"])).toBe("TQ");
    expect(newProfileId("Tiffany Quinones", ["CQ", "TQ"])).toBe("TQ2");
    expect(newProfileId("tiffany", [])).toBe("TI");
    expect(profileIdOk("TQ")).toBe(true);
    expect(profileIdOk("../x")).toBe(false);
  });
  it("imports every Chrome profile for the owner, none for others until chosen", () => {
    expect(chromeProfilesFor(undefined, OWNER_ID)).toBeNull();
    expect(chromeProfilesFor(undefined, "TQ")).toEqual([]);
    expect(chromeProfilesFor(["ChrTif"], "TQ")).toEqual(["ChrTif"]);
  });
});

describe("profile initials", () => {
  it("keeps short names and abbreviates long ones", async () => {
    const { initials } = await import("../components/ProfileSwitcher");
    expect(initials({ name: "CQ" })).toBe("CQ");
    expect(initials({ name: "Tiffany Quinones" })).toBe("TQ");
    expect(initials({ name: "Tiffany" })).toBe("T");
  });
});

describe("profile link", () => {
  it("drops ?profile= but keeps the page", async () => {
    const { withoutProfileParam } = await import("../core/profiles");
    expect(withoutProfileParam("http://192.168.0.168:5173/?profile=TQ#/launcher")).toBe("http://192.168.0.168:5173/#/launcher");
    expect(withoutProfileParam("http://h:5173/?r=1&profile=TQ#/books")).toBe("http://h:5173/?r=1#/books");
  });
});
