// Jest stand-in for react-native-iap (its Nitro native module does not exist
// under plain Node). Only the surface src/monetization/billing.ts uses.
// Listeners are captured so tests can emit purchase events.
const listeners = { updated: [], error: [] };

function subscribe(list, cb) {
  list.push(cb);
  return { remove: () => list.splice(list.indexOf(cb), 1) };
}

module.exports = {
  ErrorCode: { UserCancelled: 'user-cancelled', Unknown: 'unknown' },
  initConnection: jest.fn(async () => true),
  endConnection: jest.fn(async () => true),
  getAvailablePurchases: jest.fn(async () => []),
  requestPurchase: jest.fn(async () => null),
  acknowledgePurchaseAndroid: jest.fn(async () => true),
  purchaseUpdatedListener: jest.fn(cb => subscribe(listeners.updated, cb)),
  purchaseErrorListener: jest.fn(cb => subscribe(listeners.error, cb)),
  __emitPurchaseUpdated: purchase => listeners.updated.slice().forEach(cb => cb(purchase)),
  __emitPurchaseError: error => listeners.error.slice().forEach(cb => cb(error)),
  __resetListeners: () => {
    listeners.updated.length = 0;
    listeners.error.length = 0;
  },
};
