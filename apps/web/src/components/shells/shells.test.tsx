import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { expectNoSeriousAxeViolations } from "../../../test/axe";
import {
  ADMIN_NAV,
  HQ_NAV,
  MEMBER_NAV,
  PUBLIC_FOOTER_NAV,
  PUBLIC_NAV,
  PUBLIC_SIGN_IN,
  isActive,
  visibleNav,
  type NavItem,
} from "./nav-config";
import { AdminShell, HqShell, MemberShell, PublicShell } from "./shells";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const live = (id: string, href: string): NavItem => ({
  id,
  label: `Live ${id}`,
  href,
  status: "live",
  deliveredBy: "test",
});

describe("nav config", () => {
  const all = [
    ...PUBLIC_NAV,
    PUBLIC_SIGN_IN,
    ...PUBLIC_FOOTER_NAV,
    ...MEMBER_NAV,
    ...ADMIN_NAV,
    ...HQ_NAV,
  ];

  it("every entry is planned in Phase 3 and names the phase that delivers it", () => {
    for (const item of all) {
      expect(item.status, item.id).toBe("planned");
      expect(item.deliveredBy.length, item.id).toBeGreaterThan(0);
    }
  });

  it("zone entries use their zone prefix and unique ids", () => {
    const zones: [readonly NavItem[], string][] = [
      [MEMBER_NAV, "/app"],
      [ADMIN_NAV, "/admin"],
      [HQ_NAV, "/hq"],
    ];
    for (const [items, prefix] of zones) {
      for (const item of items) expect(item.href.startsWith(prefix), item.href).toBe(true);
      expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    }
  });

  it("the member bottom bar has the five plan.md §15.2 tabs", () => {
    expect(MEMBER_NAV.map((i) => i.label)).toEqual([
      "Overview",
      "Programming",
      "Open Source",
      "Opportunities",
      "Me",
    ]);
  });

  it("visibleNav hides planned entries unless asked; isActive matches zone roots exactly", () => {
    const items = [live("a", "/admin/students"), ...ADMIN_NAV];
    expect(visibleNav(items).map((i) => i.id)).toEqual(["a"]);
    expect(visibleNav(items, { includePlanned: true })).toHaveLength(items.length);
    expect(isActive(live("x", "/admin"), "/admin")).toBe(true);
    expect(isActive(live("x", "/admin"), "/admin/students")).toBe(false);
    expect(isActive(live("x", "/admin/students"), "/admin/students/123")).toBe(true);
    expect(isActive(live("x", "/admin/students"), "/admin/studentsx")).toBe(false);
  });
});

describe("shells", () => {
  it("PublicShell: skip link, landmarks, and no links for planned entries by default", async () => {
    const { container } = render(
      <PublicShell pathname="/">
        <h1>Home</h1>
      </PublicShell>,
    );
    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute(
      "href",
      "#main-content",
    );
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    // Practice, Events, Sign In and footer links are all planned: nothing to click yet.
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByText("Practice")).toBeNull();
    await expectNoSeriousAxeViolations(container);
  });

  it("PublicShell gallery mode shows Practice and Student Sign In as inert planned text", () => {
    render(
      <PublicShell pathname="/" includePlanned>
        <p>x</p>
      </PublicShell>,
    );
    for (const label of ["Practice", "Student Sign In"]) {
      const el = screen.getByText(label);
      expect(el.closest("a")).toBeNull();
      expect(el.closest("[aria-disabled='true']")).toHaveTextContent(`${label}(planned)`);
    }
  });

  it("MemberShell: live entries become links with aria-current, plus a bottom tab bar", async () => {
    const nav = [live("overview", "/app"), live("programming", "/app/programming")];
    const { container } = render(
      <MemberShell pathname="/app/programming/leetcode" nav={nav}>
        <h1>Programming</h1>
      </MemberShell>,
    );
    const tabs = screen.getByRole("navigation", { name: "Portal tabs" });
    expect(tabs.className).toContain("sm:hidden");
    const current = within(tabs).getByRole("link", { name: "Live programming" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(within(tabs).getByRole("link", { name: "Live overview" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(screen.getByRole("navigation", { name: "Portal" })).toBeInTheDocument();
    await expectNoSeriousAxeViolations(container);
  });

  it("AdminShell: campus badge with text, sidebar nav and a keyboard-operable menu drawer", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <AdminShell
        pathname="/admin/students"
        nav={[live("students", "/admin/students")]}
        campusName="Campus A"
      >
        <h1>Students</h1>
      </AdminShell>,
    );
    expect(screen.getByText("Campus A").closest("[data-tone]")).toHaveTextContent(
      "Campus: Campus A",
    );
    expect(screen.getByRole("navigation", { name: "Campus admin navigation" })).toBeInTheDocument();
    await expectNoSeriousAxeViolations(container);

    const menuButton = screen.getByRole("button", { name: "Open menu" });
    menuButton.focus();
    await user.keyboard("{Enter}");
    const drawer = await screen.findByRole("dialog", { name: "Campus admin navigation" });
    expect(within(drawer).getByRole("link", { name: "Live students" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(menuButton).toHaveFocus();
    });
  });

  it("HqShell renders the campus-selector slot and no menu when there is no live nav", () => {
    render(
      <HqShell
        pathname="/hq"
        campusSelector={
          <label>
            Campus{" "}
            <select>
              <option>All campuses</option>
            </select>
          </label>
        }
      >
        <h1>HQ</h1>
      </HqShell>,
    );
    expect(screen.getByRole("combobox", { name: "Campus" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open menu" })).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
