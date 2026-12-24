// Sends new payments of 999 simulated cards at a steady rate. operations/scripts/load.py starts it.
import { check } from "k6";
import http from "k6/http";

const cards = JSON.parse(open("/loadtest/cards.json")); // [card, latitude, longitude]
const categories = ["grocery_pos", "gas_transport", "home", "shopping_pos", "kids_pets", "food_dining", "shopping_net"];

export const options = {
  scenarios: {
    payments: {
      executor: "constant-arrival-rate", // sends on time, even when answers are slow
      rate: Number(__ENV.RATE),
      duration: __ENV.DURATION,
      preAllocatedVUs: 100,
      maxVUs: 400,
    },
  },
  summaryTrendStats: ["med", "p(99)", "max"],
};

const near = (place) => place + Math.random() - 0.5; // up to about 55 km away

export default function () {
  const [cardId, lat, long] = cards[Math.floor(Math.random() * cards.length)];
  const payment = {
    paymentId: `${__ENV.RUN}-${__VU}-${__ITER}`,
    cardId,
    amountPaise: Math.round(18_000 + 810_000 * Math.random() ** 2),
    category: categories[Math.floor(Math.random() * categories.length)],
    merchant: "Load Test Shop",
    merchantLat: near(lat),
    merchantLong: near(long),
    paidAt: new Date().toISOString(),
  };
  const answer = http.post("http://payment-api:8080/payments", JSON.stringify(payment), {
    headers: { "Content-Type": "application/json" },
    timeout: "10s",
  });
  check(answer, { accepted: ({ status }) => status === 202 });
}

export function handleSummary({ metrics }) {
  const { med, "p(99)": p99, max } = metrics.http_req_duration.values;
  const result = {
    sent: metrics.http_reqs.values.count,
    accepted: metrics.checks.values.passes,
    not_sent_in_time: metrics.dropped_iterations?.values.count ?? 0,
    accept_ms: { median: med, p99, max },
  };
  return { stdout: `\nRESULT ${JSON.stringify(result)}\n` };
}
