import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { createMockRoom } from "@baditaflorin/mesh-common/testing";
import { Feature, formatDuration } from "../../src/Feature";
import { config } from "../../src/config";

describe("Feature (component)", () => {
  it("renders the pairing desk when connected", () => {
    const room = createMockRoom();
    render(<Feature room={room} config={config} />);
    expect(screen.getByRole("heading", { name: /Good conversations/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Run this breakout/i })).toBeInTheDocument();
  });

  it("shows a connecting state when room is null", () => {
    render(<Feature room={null} config={config} />);
    expect(screen.getByText(/Joining room/i)).toBeInTheDocument();
  });

  it("remembers who was with whom, and says when everybody has met", () => {
    const room = createMockRoom({ peerId: "ana" });
    const now = Date.now();
    for (const id of ["mihai", "ioana", "tom"]) room.doc.getMap("__mesh_roster").set(id, now);
    render(<Feature room={room} config={config} />);
    fireEvent.click(screen.getByRole("button", { name: "Run this breakout" }));
    const partners = new Set<string>();
    for (const [label, status] of [
      ["Start breakouts", "4 pairs have not met yet."],
      ["Rotate pairs now", "2 pairs have not met yet."],
      ["Rotate pairs now", /With this round everybody has met everybody/],
    ] as const) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      partners.add(screen.getByText(/^Meet /).textContent ?? "");
      expect(screen.getByText(status)).toBeInTheDocument();
    }
    expect(partners.size).toBe(3);
    fireEvent.click(screen.getByRole("button", { name: "Rotate pairs now" }));
    expect(screen.getByText(/have begun again/)).toBeInTheDocument();
    expect(screen.getByText("Round 4")).toBeInTheDocument();
  });

  it("formats a shared timer readout", () => {
    expect(formatDuration(65_000)).toBe("1:05");
    expect(formatDuration(0)).toBe("0:00");
  });
});
