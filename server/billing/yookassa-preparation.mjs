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

export function verifiedRefund(order, refund, { sandbox = false, payment } = {}) {
  // Refund objects do not carry the payment's test flag. Verify the parent too.
  if (verifiedPayment(order, payment, { sandbox }).status !== 'succeeded') throw Error('Refund parent payment is not successful');
  if (!refund || typeof refund.id !== 'string' || !refund.id
    || refund.payment_id !== order.provider_payment_id
    || refund.amount?.currency !== order.currency
    || !/^\d+\.\d{2}$/.test(refund.amount?.value ?? '')
    || !['pending', 'succeeded', 'canceled'].includes(refund.status)) throw Error('Refund identity verification failed');
  const [whole, fraction] = refund.amount.value.split('.');
  const amount = Number(whole) * 100 + Number(fraction);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > order.amount_kopecks) throw Error('Refund amount mismatch');
  return { orderId: order.id, refundId: refund.id, paymentId: refund.payment_id,
    status: refund.status, amountKopecks: amount, currency: order.currency };
}

export async function reconcileRefund({ order, notification, retrieveRefund, retrievePayment, commitVerified, sandbox = false }) {
  const id = notification?.object?.id;
  if (typeof id !== 'string' || !id) throw Error('Missing refund identifier');
  const current = await retrieveRefund(id);
  if (current?.id !== id) throw Error('Refund identifier mismatch');
  const payment = await retrievePayment(order.provider_payment_id);
  return commitVerified(verifiedRefund(order, current, { sandbox, payment }));
}
