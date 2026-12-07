// Not wired to HTTP or credentials. Integration preparation; no live requests.
// The future host supplies an authenticated YooKassa GET and an atomic DB commit.
export function verifiedPayment(order, payment, { sandbox = false } = {}) {
  if (!payment || payment.id !== order.provider_payment_id || payment.test !== sandbox
    || payment.metadata?.order_id !== order.id || payment.metadata?.trainer_id !== order.trainer_id
    || payment.amount?.currency !== 'RUB' || !/^\d+\.\d{2}$/.test(payment.amount?.value ?? '')) {
    throw Error('Payment identity verification failed');
  }
  const [whole, fraction] = payment.amount.value.split('.');
  const amount = Number(whole) * 100 + Number(fraction);
  if (!Number.isSafeInteger(amount) || amount !== order.amount_kopecks) throw Error('Payment amount mismatch');
  if (!['succeeded', 'canceled', 'pending', 'waiting_for_capture'].includes(payment.status)
    || (payment.status === 'succeeded' && payment.paid !== true)) throw Error('Payment state mismatch');
  return {
    orderId: order.id, paymentId: payment.id, amountKopecks: amount, currency: 'RUB',
    status: payment.status === 'waiting_for_capture' ? 'pending' : payment.status,
  };
}

export async function reconcilePayment({ order, notification, retrievePayment, commitVerified, sandbox = false }) {
  if (!order.provider_payment_id || notification?.object?.id !== order.provider_payment_id) {
    throw Error('Notification does not match the stored order');
  }
  // Notification status, amount, paid flag and metadata are untrusted.
  // GET to the provider is mandatory; a caller must not replace it with the body.
  const current = await retrievePayment(order.provider_payment_id);
  const verified = verifiedPayment(order, current, { sandbox });
  return commitVerified(verified);
}
