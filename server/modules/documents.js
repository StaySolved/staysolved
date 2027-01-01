// modules/documents.js
// Document control: controlled documents, their versions and approvals.
// How a declaration is read: modules/index.js.

module.exports = {
  key: 'documents',
  name: 'Document control',
  description: 'Controlled documents and approvals',
  defaultOn: false,

  api: [
    '/documents'
  ],

  // The role form shows a row per area with a level; a level holds its own permissions and
  // those of the levels before it (index.js)
  areas: [
    { key: 'documents', levels: ['read', 'manage'] }
  ],
  permissions: {
    VIEW_DOCUMENTS: {
      name: 'View Documents',
      description: 'Access the document control system, view documents, and download files',
      group: 'documents',
      level: 'documents.read'
    },
    MANAGE_DOCUMENTS: {
      name: 'Manage Documents',
      description: 'Upload, edit, delete, version, and manage controlled documents',
      group: 'documents',
      level: 'documents.manage'
    },
    APPROVE_DOCUMENTS: {
      name: 'Approve Documents',
      description: 'Approve a new revision of a document, where the plant\'s rule asks for it (not one you uploaded)',
      group: 'documents',
      alone: true
    }
  },

  pages: [
    { path: '/document-control', page: 'DocumentControl', any: ['VIEW_DOCUMENTS'], menu: [{ in: 'operations', section: 'documentation', label: 'documentControl' }] }
  ],

  collections: ['documents']
};
