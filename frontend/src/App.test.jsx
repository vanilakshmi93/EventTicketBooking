import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("Event Ticket Booking", () => {
  test("logs in, loads events with the JWT, and books a ticket", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url === "/api/auth/login") {
        return Response.json({
          accessToken: "test-token",
          user: {
            userId: "user-1",
            name: "Asha Rao",
            email: "asha@example.com",
            role: "user",
          },
        });
      }
      if (url.startsWith("/api/events/search")) {
        return Response.json({
          items: [{
            eventId: "event-1",
            eventCode: "EVT-1",
            name: "Summer Concert",
            venue: "City Arena",
            category: "concert",
            startsAt: "2028-06-20T18:30:00.000Z",
            ticketPriceRupees: 2500,
            currency: "INR",
            availableSeats: 8,
          }],
          page: 1,
          limit: 20,
          total: 1,
        });
      }
      if (url === "/api/events/event-1/book") {
        return Response.json({ booking: { bookingId: "booking-1" } }, { status: 201 });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);

    await user.type(screen.getByLabelText(/email/i), "asha@example.com");
    await user.type(screen.getByLabelText(/password/i), "correct-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText("Summer Concert")).toBeInTheDocument();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/events/search"),
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: "Bearer test-token" }),
        }),
      );
    });
    await user.click(screen.getByRole("button", { name: /^book$/i }));
    await user.clear(screen.getByLabelText("Tickets"));
    await user.type(screen.getByLabelText("Tickets"), "2");
    await user.click(screen.getByRole("button", { name: /book tickets/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(/booking confirmed/i);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/events/event-1/book",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ tickets: 2 }),
      }),
    );
  });

  test("lists bookings and cancels a cancellable booking", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url === "/api/auth/login") {
        return Response.json({
          accessToken: "test-token",
          user: { userId: "user-1", name: "Asha", email: "asha@example.com", role: "user" },
        });
      }
      if (url.startsWith("/api/events/search")) {
        return Response.json({ items: [], page: 1, limit: 20, total: 0 });
      }
      if (url === "/api/bookings/me") {
        return Response.json({
          items: [{
            bookingId: "booking-1",
            eventId: "event-1",
            tickets: 2,
            totalPriceRupees: 5000,
            status: "confirmed",
            event: {
              eventId: "event-1",
              name: "Summer Concert",
              venue: "City Arena",
              startsAt: "2028-06-20T18:30:00.000Z",
            },
          }],
        });
      }
      if (url === "/api/bookings/booking-1/cancel" && options.method === "POST") {
        return Response.json({
          booking: { bookingId: "booking-1", status: "cancelled" },
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);

    await user.type(screen.getByLabelText(/email/i), "asha@example.com");
    await user.type(screen.getByLabelText(/password/i), "correct-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    await user.click(await screen.findByRole("button", { name: "My Bookings" }));

    expect(await screen.findByText("Summer Concert")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByText(/booking cancelled and seats released/i)).toBeInTheDocument();
  });

  test("displays server validation errors on the sign-in form", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({
        error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password." },
      }, { status: 401 })),
    );
    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "bad@example.com");
    await user.type(screen.getByLabelText(/password/i), "incorrect");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password.");
  });

  test("creates an event from the admin form and clears it after success", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url === "/api/auth/login") {
        return Response.json({
          accessToken: "admin-token",
          user: { userId: "admin-1", name: "Admin", email: "admin@example.com", role: "admin" },
        });
      }
      if (url.startsWith("/api/events/search")) {
        return Response.json({ items: [], page: 1, limit: 20, total: 0 });
      }
      if (url === "/api/events?limit=100") {
        return Response.json({ items: [], page: 1, limit: 100, total: 0 });
      }
      if (url === "/api/events" && options.method === "POST") {
        return Response.json({ event: { eventId: "event-1" } }, { status: 201 });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);

    await user.type(screen.getByLabelText(/email/i), "admin@example.com");
    await user.type(screen.getByLabelText(/password/i), "correct-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    await user.click(await screen.findByRole("button", { name: "Manage events" }));

    await user.type(screen.getByLabelText("Event name"), "Summer Concert");
    await user.type(screen.getByLabelText("Venue"), "City Arena");
    await user.selectOptions(screen.getByLabelText("Category"), "concert");
    fireEvent.change(screen.getByLabelText("Start time"), {
      target: { value: "2028-06-20T18:30" },
    });
    await user.type(screen.getByLabelText("Ticket price (INR)"), "125.50");
    await user.type(screen.getByLabelText("Seats"), "20");
    await user.click(screen.getByRole("button", { name: "Create event" }));

    expect(await screen.findByText("Event created.")).toBeInTheDocument();
    const createCall = fetchMock.mock.calls.find(([url, options]) =>
      url === "/api/events" && options.method === "POST");
    expect(JSON.parse(createCall[1].body)).toMatchObject({
      name: "Summer Concert",
      ticketPriceRupees: 125.5,
      totalSeats: 20,
      startsAt: new Date("2028-06-20T18:30").toISOString(),
    });
    expect(screen.getByLabelText("Event name")).toHaveValue("");
  });

  test("adds seats to an event and refreshes the admin inventory", async () => {
    const user = userEvent.setup();
    const event = {
      eventId: "event-1",
      eventCode: "EVT-1",
      name: "Summer Concert",
      venue: "City Arena",
      category: "concert",
      startsAt: "2028-06-20T18:30:00.000Z",
      ticketPriceRupees: 2500,
      currency: "INR",
      totalSeats: 10,
      availableSeats: 8,
    };
    let updatedEvent = { ...event };
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url === "/api/auth/login") {
        return Response.json({
          accessToken: "admin-token",
          user: { userId: "admin-1", name: "Admin", email: "admin@example.com", role: "admin" },
        });
      }
      if (url.startsWith("/api/events/search")) {
        return Response.json({ items: [], page: 1, limit: 20, total: 0 });
      }
      if (url === "/api/events?limit=100") {
        return Response.json({ items: [updatedEvent], page: 1, limit: 100, total: 1 });
      }
      if (url === "/api/events/event-1/add-seats" && options.method === "POST") {
        const { seats } = JSON.parse(options.body);
        updatedEvent = {
          ...updatedEvent,
          totalSeats: updatedEvent.totalSeats + seats,
          availableSeats: updatedEvent.availableSeats + seats,
        };
        return Response.json({ event: updatedEvent });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);

    await user.type(screen.getByLabelText(/email/i), "admin@example.com");
    await user.type(screen.getByLabelText(/password/i), "correct-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    await user.click(await screen.findByRole("button", { name: "Manage events" }));
    await user.click(await screen.findByRole("button", { name: "Add seats" }));
    await user.type(screen.getByLabelText("Seats to add to Summer Concert"), "5");
    await user.click(screen.getByRole("button", { name: "Confirm add seats" }));

    expect(await screen.findByText("5 seats added to Summer Concert.")).toBeInTheDocument();
    expect(await screen.findByText("13 / 15 seats")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/events/event-1/add-seats",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ seats: 5 }),
      }),
    );
  });

  test("sends date and rupee price filters in the API's expected format", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url) => {
      if (url === "/api/auth/login") {
        return Response.json({
          accessToken: "user-token",
          user: { userId: "user-1", name: "Asha", email: "asha@example.com", role: "user" },
        });
      }
      if (url.startsWith("/api/events/search")) {
        return Response.json({ items: [], page: 1, limit: 20, total: 0 });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);

    await user.type(screen.getByLabelText(/email/i), "asha@example.com");
    await user.type(screen.getByLabelText(/password/i), "correct-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    await screen.findByText("Upcoming events");
    fireEvent.change(screen.getByLabelText("Starts after"), {
      target: { value: "2028-06-01T10:00" },
    });
    await user.type(screen.getByLabelText("Minimum price (INR)"), "125");
    await user.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => {
      const requestUrl = fetchMock.mock.calls
        .map(([url]) => url)
        .find((url) => url.includes("from="));
      expect(requestUrl).toBeTruthy();
      const params = new URLSearchParams(requestUrl.split("?")[1]);
      expect(params.get("from")).toBe(new Date("2028-06-01T10:00").toISOString());
      expect(params.get("minPriceRupees")).toBe("125");
    });
  });
});
