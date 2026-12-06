import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { api } from "../../api/client";
import { AdminControlPage } from "./AdminControlPage";

describe("AdminControlPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders controllable services, demo scenario, and executes Stop action", async () => {
    vi.spyOn(api, "getControlServices")
      .mockResolvedValueOnce([
        { name: "products", state: "running", health: "healthy", replicas: 1, uptime: "5m 10s" },
      ])
      .mockResolvedValueOnce([
        { name: "products", state: "exited", health: "stopped", replicas: 1, uptime: "—" },
      ]);
    vi.spyOn(api, "getControlLog")
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { who: "admin@shop.com", what: "stop products", service: "products", action: "stop", when: "2026-12-04T18:00:00Z" },
      ]);
    const ctrlSpy = vi.spyOn(api, "controlService").mockResolvedValue({
      name: "products",
      state: "exited",
      health: "stopped",
      replicas: 1,
      uptime: "—",
    });

    render(
      <MemoryRouter>
        <AdminControlPage />
      </MemoryRouter>
    );

    await screen.findByText("Failure Control Panel");
    expect(screen.getByText("Demo scenario")).toBeInTheDocument();
    expect(screen.getByText("running")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Stop" }));

    await waitFor(() => {
      expect(ctrlSpy).toHaveBeenCalledWith("products", "stop");
      expect(screen.getByText("stop products")).toBeInTheDocument();
    });
  });
});
