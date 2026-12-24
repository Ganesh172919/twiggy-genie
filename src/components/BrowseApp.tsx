'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { api, errorMessage, jsonBody } from '@/lib/client-api';
import type {
  AddToCartResult,
  CartView,
  MenuDish,
  MenuResult,
  OrderView,
  PlaceOrderResult,
  PreviewView,
  SearchResult,
} from '@/lib/commerce/views';
import { CartPanel } from './chat/CartPanel';
import { OrderTracker } from './chat/OrderTracker';
import { PreviewCard, ReconfirmCard } from './chat/PreviewCard';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const customerNote = (note: string) =>
  note
    .replace(/\bTell the user[^.!?]*[.!?]?/g, '')
    .replace(/\bNever order these[.!?]?/g, '')
    .replace(/the user's/g, 'your')
    .trim();

/** Direct commerce UI: works independently of the LLM, with the same server guardrails. */
export function BrowseApp({ initialSearch, initialCart }: { initialSearch: SearchResult; initialCart: CartView }) {
  const [search, setSearch] = useState(initialSearch);
  const [menu, setMenu] = useState<MenuResult>();
  const [cart, setCart] = useState(initialCart);
  const [query, setQuery] = useState('');
  const [price, setPrice] = useState('');
  const [eta, setEta] = useState('');
  const [rating, setRating] = useState('');
  const [sort, setSort] = useState('relevance');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [preview, setPreview] = useState<PreviewView>();
  const [reconfirm, setReconfirm] = useState<PlaceOrderResult>();
  const [order, setOrder] = useState<OrderView>();
  const [replacement, setReplacement] = useState<MenuDish>();
  const locked = useRef(false);
  const requestNumber = useRef(0);
  const checkoutRef = useRef<HTMLDivElement>(null);
  const cartRef = useRef<HTMLElement>(null);

  function cartChanged(next: CartView) {
    setCart((current) => (next.version >= current.version ? next : current));
    setPreview(undefined);
    setReconfirm(undefined);
    setReplacement(undefined);
  }

  async function mutate(action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      await action();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  async function find(event: React.FormEvent) {
    event.preventDefault();
    const id = ++requestNumber.current;
    setLoading(true);
    setError(undefined);
    setNotice(undefined);
    const params = new URLSearchParams({ query, sort, limit: '20' });
    if (price) params.set('max_price', price);
    if (eta) params.set('max_eta', eta);
    if (rating) params.set('min_rating', rating);
    try {
      const result = await api<SearchResult>(`/api/restaurants?${params}`);
      if (id === requestNumber.current) {
        setSearch(result);
        setMenu(undefined);
      }
    } catch (error) {
      if (id === requestNumber.current) setError(errorMessage(error));
    } finally {
      if (id === requestNumber.current) setLoading(false);
    }
  }

  async function openMenu(restaurantId: string) {
    await mutate(async () => {
      setMenu(await api<MenuResult>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`));
      setReplacement(undefined);
    });
  }

  async function add(dish: MenuDish, replace = false) {
    if (menu && cart.restaurant && menu.restaurant.restaurant_id !== cart.restaurant.restaurant_id && !replace) {
      setReplacement(dish);
      return;
    }
    await mutate(async () => {
      const result = await api<AddToCartResult>(
        '/api/cart/items',
        jsonBody('POST', { dish_id: dish.dish_id, quantity: 1, replace_cart: replace }),
      );
      cartChanged(result.cart);
      setNotice(`${dish.name} added to your cart.`);
    });
  }

  async function review() {
    await mutate(async () => {
      setPreview(await api<PreviewView>('/api/orders/preview', jsonBody('POST', {})));
      setReconfirm(undefined);
      checkoutRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  async function place(ack?: string) {
    if (!preview) return;
    await mutate(async () => {
      try {
        const result = await api<PlaceOrderResult>(
          '/api/orders',
          jsonBody('POST', { confirmation_id: preview.confirmation_id, high_value_ack_code: ack }),
        );
        if (result.status === 'reconfirmation_required') {
          setReconfirm(result);
          return;
        }
        // Placement succeeded: retire the confirmation even if refreshing the cart fails.
        setPreview(undefined);
        setReconfirm(undefined);
        setOrder(result.order);
        setNotice(result.message);
        cartChanged(await api<CartView>('/api/cart'));
      } catch (error) {
        setPreview(undefined);
        setReconfirm(undefined);
        throw error;
      }
    });
  }

  return (
    <main className="mx-auto max-w-7xl space-y-5 px-4 pb-24 pt-6 lg:pb-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-brand-700">Fresh picks, your preferences</p>
          <h1 className="mt-1 text-3xl font-bold">Explore {search.city}</h1>
          <p className="mt-2 text-stone-600">
            Menus are filtered for your diet and allergies. Review every order before confirming.
          </p>
        </div>
        <Link className="btn-secondary" href="/chat">
          Ask Genie to choose
        </Link>
      </div>

      <form
        onSubmit={find}
        className="card grid items-end gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]"
      >
        <label>
          <span className="label">Restaurant, dish or cuisine</span>
          <input
            className="input"
            placeholder="Try dosa, biryani or something spicy"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={120}
          />
        </label>
        <label>
          <span className="label">Max dish price (₹)</span>
          <input
            className="input"
            type="number"
            min={1}
            max={100000}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="Any price"
          />
        </label>
        <label>
          <span className="label">Delivery within</span>
          <select className="input" value={eta} onChange={(e) => setEta(e.target.value)}>
            <option value="">Any time</option>
            <option value="30">30 minutes</option>
            <option value="45">45 minutes</option>
            <option value="60">60 minutes</option>
          </select>
        </label>
        <label>
          <span className="label">Minimum rating</span>
          <select className="input" value={rating} onChange={(e) => setRating(e.target.value)}>
            <option value="">Any rating</option>
            <option value="4">4+</option>
            <option value="4.5">4.5+</option>
          </select>
        </label>
        <label>
          <span className="label">Sort by</span>
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="relevance">Best match</option>
            <option value="rating">Top rated</option>
            <option value="eta">Fastest</option>
            <option value="price">Lowest price</option>
          </select>
        </label>
        <button className="btn-primary" disabled={loading}>
          {loading ? 'Searching…' : 'Find food'}
        </button>
      </form>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">
          {notice}
        </p>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_350px]">
        <section aria-label={menu ? 'Restaurant menu' : 'Restaurant results'} className="min-w-0 space-y-4">
          {menu ? (
            <>
              <button
                className="btn-secondary"
                onClick={() => {
                  setMenu(undefined);
                  setReplacement(undefined);
                }}
              >
                All restaurants
              </button>
              <div className="card p-5">
                <h2 className="text-2xl font-semibold">{menu.restaurant.name}</h2>
                <p className="mt-1 text-sm text-stone-600">
                  {menu.restaurant.cuisine} · ★ {menu.restaurant.rating} · {menu.eta_range_minutes.min}–
                  {menu.eta_range_minutes.max} min
                </p>
                <p className="mt-3 text-sm text-stone-600">{menu.restaurant.description}</p>
                <p className="mt-2 text-sm text-stone-500">
                  {menu.dishes.length} safe dishes · {menu.hidden_dish_count} hidden for your preferences
                </p>
              </div>
              {replacement && (
                <div role="alert" className="card space-y-3 border-amber-300 bg-amber-50 p-4">
                  <p>
                    Your cart is from {cart.restaurant?.name}. Start a new cart at {menu.restaurant.name} with{' '}
                    {replacement.name}?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button className="btn-primary" disabled={busy} onClick={() => add(replacement, true)}>
                      Start new cart
                    </button>
                    <button className="btn-secondary" disabled={busy} onClick={() => setReplacement(undefined)}>
                      Keep current cart
                    </button>
                  </div>
                </div>
              )}
              {menu.dishes.length === 0 && (
                <p className="card p-5">No dishes match your diet and allergies here. Try another restaurant.</p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                {menu.dishes.map((dish) => (
                  <article key={dish.dish_id} className="card flex flex-col p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold">{dish.name}</h3>
                      <span className="shrink-0 font-semibold">{inr(dish.price)}</span>
                    </div>
                    <p className="mt-2 text-sm text-stone-500">
                      {dish.veg_type === 'veg' ? 'Vegetarian' : dish.veg_type === 'egg' ? 'Contains egg' : 'Non-veg'} ·
                      Spice {dish.spice_level}/5 · ★ {dish.rating}
                    </p>
                    <p className="mt-1 text-sm text-stone-500">
                      {dish.eta_minutes} min{dish.jain_friendly && ' · Jain friendly'}
                    </p>
                    <p className="mb-4 mt-2 text-sm text-stone-500">
                      Allergens: {dish.allergens.length ? dish.allergens.join(', ').replace(/_/g, ' ') : 'none listed'}
                    </p>
                    <button
                      className="btn-secondary mt-auto"
                      aria-label={`Add ${dish.name} to cart`}
                      disabled={busy || !menu.restaurant.accepting_orders || !dish.compatible}
                      onClick={() => add(dish)}
                    >
                      {menu.restaurant.accepting_orders ? 'Add to cart' : 'Closed'}
                    </button>
                  </article>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap justify-between gap-2 text-sm text-stone-500">
                <span>
                  {search.total_matches} matching restaurants · {search.delivery_locality}
                </span>
                <span>
                  {search.constraints_applied.diet} ·{' '}
                  {search.constraints_applied.avoid_allergens.length
                    ? `Avoiding ${search.constraints_applied.avoid_allergens.join(', ')}`
                    : 'No allergies recorded'}
                </span>
              </div>
              {search.notes
                .map(customerNote)
                .filter(Boolean)
                .map((note) => (
                  <p key={note} className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                    {note}
                  </p>
                ))}
              {search.results.length === 0 && (
                <div className="card p-6">
                  <h2 className="font-semibold">No safe matches for these filters</h2>
                  <p className="mt-2 text-stone-600">
                    Try a different cuisine, a higher price limit or more delivery time. Your profile’s diet and
                    allergies stay enforced.
                  </p>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                {search.results.map((restaurant) => (
                  <article key={restaurant.restaurant_id} className="card flex flex-col p-5">
                    <div className="mb-4 flex items-center justify-between">
                      <span className="rounded-lg bg-brand-50 px-3 py-1 text-sm font-medium text-brand-700">
                        {restaurant.cuisine}
                      </span>
                      <span className="text-sm font-medium">★ {restaurant.rating}</span>
                    </div>
                    <h2 className="text-lg font-semibold">{restaurant.name}</h2>
                    <p className="mt-2 line-clamp-2 text-sm text-stone-600">{restaurant.description}</p>
                    <p className="mb-4 mt-3 text-sm text-stone-500">
                      From {inr(restaurant.min_price)} · {restaurant.min_eta_minutes} min ·{' '}
                      {restaurant.matching_dish_count} safe dishes
                    </p>
                    <button
                      className="btn-secondary mt-auto"
                      aria-label={`View menu for ${restaurant.name}`}
                      disabled={busy}
                      onClick={() => openMenu(restaurant.restaurant_id)}
                    >
                      View menu
                    </button>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>

        <aside ref={cartRef} aria-label="Cart and checkout" className="scroll-mt-28 space-y-4 lg:sticky lg:top-24">
          <CartPanel
            cart={cart}
            onCartChange={cartChanged}
            onCheckout={review}
            busy={busy}
            checkoutLabel="Review order"
          />
          <div ref={checkoutRef} className="scroll-mt-28" aria-live="polite">
            {preview && (
              <PreviewCard
                preview={preview}
                active={!busy && !reconfirm}
                onConfirm={() => place()}
                onEdit={() => {
                  setPreview(undefined);
                  setReconfirm(undefined);
                }}
              />
            )}
            {reconfirm && (
              <div className="mt-3">
                <ReconfirmCard
                  total={reconfirm.total!}
                  reasons={reconfirm.reasons ?? []}
                  active={!busy}
                  onConfirm={() => place(reconfirm.high_value_ack_code)}
                />
              </div>
            )}
          </div>
          {order && (
            <OrderTracker
              key={order.order_id}
              initial={order}
              onChange={(next) => {
                setOrder(next);
                if (next.status === 'CANCELLED' || next.status === 'DELIVERED')
                  setNotice(`Order ${next.order_id}: ${next.status_label}.`);
              }}
            />
          )}
          <p className="text-sm text-stone-500">
            Pay on delivery, simulated. Above ₹2,000, checkout asks for two confirmations. Dish prices exclude delivery
            fees and tax in this demo.
          </p>
        </aside>
      </div>
      {cart.item_count > 0 && (
        <button
          className="btn-primary fixed bottom-4 left-4 right-4 z-30 justify-between shadow-lg lg:hidden"
          onClick={() => cartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        >
          <span>
            View cart · {cart.item_count} {cart.item_count === 1 ? 'item' : 'items'}
          </span>
          <span>{inr(cart.total)}</span>
        </button>
      )}
    </main>
  );
}
