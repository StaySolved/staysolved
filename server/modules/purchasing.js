// modules/purchasing.js
// Purchase requests: asked for on a wait for parts or on
// their own, several items or a service, an estimated price, approved where the plant's
// rules ask, ordered and received. services/purchaseService.js.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'purchasing',
  name: 'Purchase requests',
  defaultOn: false,

  api: [
    '/purchase-requests'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'purchasing', levels: ['ask', 'manage'] }
  ],
  permissions: {
    CREATE_PURCHASE_REQUEST: {
      name: 'Create Purchase Requests',
      description: 'Create and submit purchase requests for items and materials',
      group: 'purchase',
      level: 'purchasing.ask'
    },
    APPROVE_PURCHASE_REQUESTS: {
      name: 'Approve Purchase Requests',
      description: 'Approve or refuse a purchase request that waits for approval (the plant\'s rules say which do)',
      group: 'purchase',
      alone: true
    },
    MANAGE_PURCHASE_REQUESTS: {
      name: 'Manage Purchase Requests',
      description: 'See every purchase request, order it and say it has arrived',
      group: 'purchase',
      level: 'purchasing.manage'
    }
  },

  pages: [
    { path: '/purchase-requests', page: 'PurchaseRequestManagement', any: ['CREATE_PURCHASE_REQUEST', 'MANAGE_PURCHASE_REQUESTS'], menu: [{ in: 'operations', section: 'purchasing', label: 'purchaseRequests' }] }
  ],

  collections: ['purchase_requests']
};
