import { useEffect, useState } from "react";
import { apiRequest } from "./api";
import { AuthProvider, useAuth } from "./AuthContext";
import "./styles.css";

function formatPrice(rupees) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(rupees);
}

function formatDate(value) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function toLocalDateTime(value) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

function AuthForm({ onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    const form = new FormData(event.currentTarget);
    const data = Object.fromEntries(form.entries());
    try {
      if (mode === "register") {
        await apiRequest("/api/auth/register", { method: "POST", body: data });
        setMode("login");
        setError("Account created. Sign in to continue.");
        return;
      }
      const result = await apiRequest("/api/auth/login", {
        method: "POST",
        body: data,
      });
      onAuthenticated({ accessToken: result.accessToken, user: result.user });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="auth-heading">
        <p className="eyebrow">LIVE EXPERIENCES, ONE PLACE</p>
        <h1 id="auth-heading">
          {mode === "login" ? "Welcome back" : "Create your account"}
        </h1>
        <p className="muted">Find your next unforgettable event.</p>
        <form className="stack" onSubmit={submit}>
          {mode === "register" && (
            <label>
              Full name
              <input name="name" autoComplete="name" required maxLength={100} />
            </label>
          )}
          <label>
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
            />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={8}
              required
            />
          </label>
          {error && (
            <p className={error.startsWith("Account created") ? "notice" : "error"} role="alert">
              {error}
            </p>
          )}
          <button className="primary" type="submit" disabled={loading}>
            {loading ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setError("");
            setMode(mode === "login" ? "register" : "login");
          }}
        >
          {mode === "login" ? "New here? Create an account" : "Already have an account? Sign in"}
        </button>
      </section>
    </main>
  );
}

function EventCard({ event, onDetails }) {
  const started = new Date(event.startsAt) <= new Date();
  const canBook = event.availableSeats > 0 && !started;

  return (
    <article className="event-card">
      <div className="event-art" aria-hidden="true">
        <span>{event.category}</span>
      </div>
      <div className="event-content">
        <div className="event-heading">
          <div>
            <p className="eyebrow">{event.eventCode}</p>
            <h2>{event.name}</h2>
          </div>
          <span className="price">{formatPrice(event.ticketPriceRupees)}</span>
        </div>
        <p className="muted">{event.venue} · {formatDate(event.startsAt)}</p>
        <p className="seats">
          {event.availableSeats > 0
            ? `${event.availableSeats} seats available`
            : "Sold out"}
        </p>
        <button
          type="button"
          className="secondary"
          disabled={!canBook}
          onClick={() => onDetails(event)}
        >
          {event.availableSeats < 1 ? "Sold out" : started ? "Event started" : "Book"}
        </button>
      </div>
    </article>
  );
}

function EventSearch({ onSearch }) {
  return (
    <form className="filters" onSubmit={onSearch}>
      <label>
        Search events
        <input name="name" placeholder="Name or keyword" />
      </label>
      <label>
        Venue
        <input name="venue" placeholder="City or venue" />
      </label>
      <label>
        Category
        <select name="category" defaultValue="">
          <option value="">All categories</option>
          {["concert", "conference", "sports", "theatre"].map((item) => (
            <option key={item} value={item}>{item}</option>
          ))}
        </select>
      </label>
      <label>
        Starts after
        <input name="from" type="datetime-local" />
      </label>
      <label>
        Starts before
        <input name="to" type="datetime-local" />
      </label>
      <label>
        Minimum price (INR)
        <input name="minPrice" type="number" min="0" step="0.01" />
      </label>
      <label>
        Maximum price (INR)
        <input name="maxPrice" type="number" min="0" step="0.01" />
      </label>
      <button className="secondary" type="submit">Search</button>
    </form>
  );
}

function EventDetails({ event, onBack, onBooked, token }) {
  const [tickets, setTickets] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const canBook = event.availableSeats > 0 && new Date(event.startsAt) > new Date();
  const ticketsValid = Number.isInteger(tickets) && tickets >= 1 && tickets <= event.availableSeats;

  async function book(formEvent) {
    formEvent.preventDefault();
    setError("");
    setLoading(true);
    try {
      await apiRequest(`/api/events/${event.eventId}/book`, {
        method: "POST",
        body: { tickets },
        token,
      });
      onBooked();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="booking-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onBack();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onBack();
      }}
    >
      <section
        className="detail-panel booking-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-event-name"
      >
        <button type="button" className="link-button" onClick={onBack}>← All events</button>
        <p className="eyebrow">{event.category} · {event.eventCode}</p>
        <h2 id="booking-event-name">{event.name}</h2>
        <p className="muted">{event.venue} · {formatDate(event.startsAt)}</p>
        <p className="price large">{formatPrice(event.ticketPriceRupees)} <span>per ticket</span></p>
        <p>{event.availableSeats} seats available</p>
        <form className="booking-form grid justify-items-start gap-4" onSubmit={book}>
          <label className="quantity">
            Tickets
            <input
              type="number"
              min="1"
              max={event.availableSeats}
              step="1"
              value={tickets}
              autoFocus
              onChange={(change) => {
                const value = change.target.value;
                setTickets(value === "" ? 0 : Number(value));
              }}
            />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button
            type="submit"
            className="primary"
            disabled={loading || !canBook || !ticketsValid}
          >
            {loading ? "Booking…" : canBook ? "Book tickets" : "Booking unavailable"}
          </button>
        </form>
      </section>
    </div>
  );
}

function MyBookings({ token, onError, onCancelled }) {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState(null);
  const [message, setMessage] = useState("");

  async function loadBookings() {
    setLoading(true);
    try {
      const result = await apiRequest("/api/bookings/me", { token });
      setBookings(result.items);
    } catch (error) {
      onError(error);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBookings();
  }, []);

  async function cancel(bookingId) {
    setMessage("");
    setCancellingId(bookingId);
    try {
      await apiRequest(`/api/bookings/${bookingId}/cancel`, {
        method: "POST",
        token,
      });
      setMessage("Booking cancelled and seats released.");
      await loadBookings();
      onCancelled();
    } catch (error) {
      onError(error);
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <section>
      {message && <p className="notice" role="status">{message}</p>}
      {loading && <p role="status">Loading your bookings…</p>}
      {!loading && !bookings.length && <p className="empty">You have no bookings yet.</p>}
      {!loading && bookings.length > 0 && (
        <div className="booking-list grid gap-4">
          {bookings.map((booking) => (
            <article className="booking-card" key={booking.bookingId}>
              <div>
                <p className="eyebrow">{booking.status}</p>
                <h2>{booking.event?.name || "Event details unavailable"}</h2>
                {booking.event && (
                  <p className="muted">{booking.event.venue} · {formatDate(booking.event.startsAt)}</p>
                )}
                <p>{booking.tickets} tickets · {formatPrice(booking.totalPriceRupees)}</p>
              </div>
              {booking.status === "confirmed" && booking.event && new Date(booking.event.startsAt) > new Date() && (
                <button
                  type="button"
                  className="danger"
                  disabled={cancellingId === booking.bookingId}
                  onClick={() => cancel(booking.bookingId)}
                >
                  {cancellingId === booking.bookingId ? "Cancelling…" : "Cancel"}
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function AdminEvents({ token, onError, onUpdated }) {
  const [events, setEvents] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [editingEventId, setEditingEventId] = useState(null);
  const [addingSeatsEventId, setAddingSeatsEventId] = useState(null);
  const [addingSeats, setAddingSeats] = useState(false);

  async function loadEvents() {
    setBusy(true);
    try {
      const result = await apiRequest("/api/events?limit=100", { token });
      setEvents(result.items);
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    loadEvents();
  }, []);

  async function submitEvent(formEvent) {
    formEvent.preventDefault();
    const form = formEvent.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    const payload = {
      name: values.name,
      venue: values.venue,
      category: values.category,
      startsAt: new Date(values.startsAt).toISOString(),
      ticketPriceRupees: Number(values.ticketPriceRupees),
      totalSeats: Number(values.totalSeats),
    };
    try {
      await apiRequest("/api/events", { method: "POST", body: payload, token });
      form.reset();
      setMessage("Event created.");
      await loadEvents();
      onUpdated();
    } catch (error) {
      onError(error);
    }
  }

  async function addSeats(event, formEvent) {
    formEvent.preventDefault();
    const form = formEvent.currentTarget;
    const seats = Number(new FormData(form).get("seats"));
    if (!Number.isSafeInteger(seats) || seats <= 0) {
      onError(new Error("Enter a positive whole number of seats."));
      return;
    }
    setAddingSeats(true);
    try {
      await apiRequest(`/api/events/${event.eventId}/add-seats`, {
        method: "POST",
        body: { seats },
        token,
      });
      setAddingSeatsEventId(null);
      setMessage(`${seats} seats added to ${event.name}.`);
      await loadEvents();
      onUpdated();
    } catch (error) {
      onError(error);
    } finally {
      setAddingSeats(false);
    }
  }

  async function editEvent(event, formEvent) {
    formEvent.preventDefault();
    const form = formEvent.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    try {
      await apiRequest(`/api/events/${event.eventId}`, {
        method: "PUT",
        body: {
          name: values.name,
          venue: values.venue,
          category: values.category,
          startsAt: new Date(values.startsAt).toISOString(),
          ticketPriceRupees: Number(values.ticketPriceRupees),
        },
        token,
      });
      setEditingEventId(null);
      await loadEvents();
      onUpdated();
    } catch (error) {
      onError(error);
    }
  }

  async function deleteEvent(event) {
    if (!window.confirm(`Remove "${event.name}" from event listings?`)) return;
    try {
      await apiRequest(`/api/events/${event.eventId}`, {
        method: "DELETE",
        token,
      });
      await loadEvents();
      onUpdated();
    } catch (error) {
      onError(error);
    }
  }

  return (
    <section className="admin-layout">
      <form className="admin-form stack" onSubmit={submitEvent}>
        <h2>Create event</h2>
        <label>Event name<input name="name" required maxLength={120} /></label>
        <label>Venue<input name="venue" required maxLength={160} /></label>
        <label>
          Category
          <select name="category" required defaultValue="concert">
            {["concert", "conference", "sports", "theatre"].map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>Start time<input name="startsAt" type="datetime-local" min={toLocalDateTime(new Date())} required /></label>
        <label>Ticket price (INR)<input name="ticketPriceRupees" type="number" min="0.01" step="0.01" required /></label>
        <label>Seats<input name="totalSeats" type="number" min="1" step="1" required /></label>
        {message && <p className="notice" role="status">{message}</p>}
        <button className="primary" type="submit">Create event</button>
      </form>
      <div className="admin-list">
        <h2>Manage events</h2>
        {busy && <p role="status">Loading events…</p>}
        {events.map((event) => (
          <article className="admin-event" key={event.eventId}>
            <div><strong>{event.name}</strong><p className="muted">{event.availableSeats} / {event.totalSeats} seats</p></div>
            <div className="button-row">
              <button
                className="secondary"
                type="button"
                onClick={() => setEditingEventId(editingEventId === event.eventId ? null : event.eventId)}
              >
                {editingEventId === event.eventId ? "Close editor" : "Edit"}
              </button>
              <button
                className="secondary"
                type="button"
                onClick={() => setAddingSeatsEventId(
                  addingSeatsEventId === event.eventId ? null : event.eventId,
                )}
              >
                Add seats
              </button>
              <button className="danger" type="button" onClick={() => deleteEvent(event)}>Delete</button>
            </div>
            {addingSeatsEventId === event.eventId && (
              <form className="admin-event-edit stack" onSubmit={(formEvent) => addSeats(event, formEvent)}>
                <label>
                  Seats to add to {event.name}
                  <input
                    name="seats"
                    type="number"
                    min="1"
                    max={Number.MAX_SAFE_INTEGER}
                    step="1"
                    required
                  />
                </label>
                <div className="button-row">
                  <button className="primary" type="submit" disabled={addingSeats}>
                    {addingSeats ? "Adding seats…" : "Confirm add seats"}
                  </button>
                  <button
                    className="secondary"
                    type="button"
                    disabled={addingSeats}
                    onClick={() => setAddingSeatsEventId(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
            {editingEventId === event.eventId && (
              <form className="admin-event-edit stack" onSubmit={(formEvent) => editEvent(event, formEvent)}>
                <h3>Edit event</h3>
                <label>Event name<input name="name" defaultValue={event.name} required maxLength={120} /></label>
                <label>Venue<input name="venue" defaultValue={event.venue} required maxLength={160} /></label>
                <label>
                  Category
                  <select name="category" defaultValue={event.category} required>
                    {["concert", "conference", "sports", "theatre"].map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </label>
                <label>Start time<input name="startsAt" type="datetime-local" min={toLocalDateTime(new Date())} defaultValue={toLocalDateTime(event.startsAt)} required /></label>
                <label>Ticket price (INR)<input name="ticketPriceRupees" type="number" min="0.01" step="0.01" defaultValue={event.ticketPriceRupees.toFixed(2)} required /></label>
                <button className="primary" type="submit">Save changes</button>
              </form>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

function TicketBookingApp() {
  const { session, signIn, signOut } = useAuth();
  const [page, setPage] = useState("events");
  const [events, setEvents] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({});
  const token = session?.accessToken;

  async function loadEvents(nextFilters = filters, pageToLoad = pageNumber) {
    if (!token) return;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(pageToLoad), limit: "20" });
    for (const [key, value] of Object.entries(nextFilters)) {
      if (value) params.set(key, value);
    }
    try {
      const result = await apiRequest(`/api/events/search?${params}`, { token });
      setEvents(result.items);
      setTotal(result.total);
      setPageNumber(result.page);
    } catch (requestError) {
      handleError(requestError);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token) loadEvents({}, 1);
  }, [token]);

  function handleError(requestError) {
    setError(requestError.message);
    if (requestError.status === 401) signOut();
  }

  function search(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const nextFilters = {};
    for (const key of ["name", "venue", "category"]) {
      if (values[key]) nextFilters[key] = values[key];
    }
    for (const key of ["from", "to"]) {
      if (values[key]) nextFilters[key] = new Date(values[key]).toISOString();
    }
    for (const [field, queryKey] of [
      ["minPrice", "minPriceRupees"],
      ["maxPrice", "maxPriceRupees"],
    ]) {
      if (values[field] !== "") {
        nextFilters[queryKey] = String(Number(values[field]));
      }
    }
    setFilters(nextFilters);
    loadEvents(nextFilters, 1);
  }

  function showBookingConfirmation() {
    setSelectedEvent(null);
    setError("");
    setMessage("Booking confirmed. Your ticket is in My Bookings.");
    setPage("bookings");
    loadEvents();
  }

  if (!session) return <AuthForm onAuthenticated={signIn} />;

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#events" onClick={(event) => { event.preventDefault(); setPage("events"); }}>
          <span className="brand-mark">E</span> Eventide
        </a>
        <nav aria-label="Main navigation">
          <button type="button" className={page === "events" ? "nav-link active" : "nav-link"} onClick={() => { setSelectedEvent(null); setPage("events"); }}>
            Explore
          </button>
          <button type="button" className={page === "bookings" ? "nav-link active" : "nav-link"} onClick={() => { setError(""); setPage("bookings"); }}>
            My Bookings
          </button>
          {session.user.role === "admin" && (
            <button type="button" className={page === "admin" ? "nav-link active" : "nav-link"} onClick={() => { setError(""); setPage("admin"); }}>
              Manage events
            </button>
          )}
        </nav>
        <div className="account">
          <span>{session.user.name}</span>
          <button type="button" className="link-button" onClick={() => { signOut(); setPage("events"); }}>
            Sign out
          </button>
        </div>
      </header>
      <main className="main-content">
        {error && <p className="error banner" role="alert">{error}</p>}
        {page === "events" && (
          <>
            <section className="hero">
              <p className="eyebrow">MAKE ROOM FOR SOMETHING GREAT</p>
              <h1>Find your next<br /><span>great night out.</span></h1>
              <p className="muted">Discover live music, ideas, sport and more.</p>
            </section>
            <EventSearch onSearch={search} />
            {message && <p className="notice" role="status">{message}</p>}
            <div className="section-title">
              <div><p className="eyebrow">CURATED FOR YOU</p><h2>Upcoming events</h2></div>
              <span className="muted">{total} events</span>
            </div>
            {loading ? <p role="status">Loading events…</p> : events.length ? (
              <div className="event-grid">
                {events.map((event) => (
                  <EventCard key={event.eventId} event={event} onDetails={(item) => setSelectedEvent(item)} />
                ))}
              </div>
            ) : <p className="empty">No events match your search. Try another filter.</p>}
            {selectedEvent && (
              <EventDetails
                event={selectedEvent}
                token={token}
                onBack={() => setSelectedEvent(null)}
                onBooked={showBookingConfirmation}
              />
            )}
            {total > 20 && (
              <div className="pagination flex items-center justify-center gap-4 p-8">
                <button className="secondary" type="button" disabled={pageNumber <= 1} onClick={() => loadEvents(filters, pageNumber - 1)}>Previous</button>
                <span>Page {pageNumber}</span>
                <button className="secondary" type="button" disabled={pageNumber * 20 >= total} onClick={() => loadEvents(filters, pageNumber + 1)}>Next</button>
              </div>
            )}
          </>
        )}
        {page === "bookings" && (
          <>
            <section className="page-heading"><p className="eyebrow">YOUR PLANS</p><h1>My Bookings</h1></section>
            {message && <p className="notice banner" role="status">{message}</p>}
            <MyBookings token={token} onError={handleError} onCancelled={() => loadEvents()} />
          </>
        )}
        {page === "admin" && session.user.role === "admin" && (
          <>
            <section className="page-heading"><p className="eyebrow">ADMINISTRATION</p><h1>Event management</h1></section>
            <AdminEvents token={token} onError={handleError} onUpdated={() => loadEvents()} />
          </>
        )}
      </main>
    </div>
  );
}

export default function App() {
  return <AuthProvider><TicketBookingApp /></AuthProvider>;
}
