// client/.eslintrc.cjs
// The client's lint rules (moved out of package.json so the i18n rule can extend its own
// defaults). Every screen's words come from the language files: i18next/no-literal-string
// applies to every source file, not to a list. A lowercase key or identifier ('stopped',
// 'onCall') and a colour code are never words a person reads, so they are let through.
const i18nDefaults = require('eslint-plugin-i18next/lib/options/defaults');

const config = {
  "extends": [
    "react-app",
    "react-app/jest"
  ],
  "overrides": [
    {
      "files": [
        "src/**/*.test.js"
      ],
      "globals": {
        "vi": "readonly"
      }
    },
    {
      "files": [
        "src/**/*.js"
      ],
      "plugins": [
        "i18next"
      ],
      "rules": {
        "i18next/no-literal-string": [
          "error",
          {
            "mode": "jsx-only",
            "jsx-attributes": {
              "include": [
                "placeholder",
                "title",
                "aria-label",
                "alt",
                "label",
                "message",
                "emptyMessage",
                "subtitle",
                "confirmText",
                "cancelText",
                "description",
                "allLabel",
                "tooltip",
                "helperText",
                "text"
              ]
            },
            "callees": {
              "exclude": [
                "i18n(ext)?",
                "t",
                "require",
                "addEventListener",
                "removeEventListener",
                "postMessage",
                "getElementById",
                "dispatch",
                "commit",
                "includes",
                "indexOf",
                "endsWith",
                "startsWith",
                "isModuleOn",
                "hasPermission",
                "formatDate",
                "formatDay",
                "timeAgo",
                "formatNumber",
                "navigate",
                "querySelector",
                "localName",
                "problemName",
                "productNameOf",
                "localLabel",
                "label",
                "workNoteText",
                "canPerformAction",
                "canPerform",
                "hasAnyPermission",
                "getStatusVariant",
                "setFilter",
                "updateField",
                "handleChange",
                "handleAction",
                "handleChangeoverAction",
                "onAction",
                "common",
                "part",
                "pick",
                "many",
                "pressable",
                "one"
              ]
            }
          }
        ]
      },
      "excludedFiles": [
        "src/**/*.test.js",
        "src/testUtils/**"
      ]
    }
  ],
  "rules": {
    "jsx-a11y/no-redundant-roles": "error",
    "jsx-a11y/img-redundant-alt": "error",
    "jsx-a11y/aria-role": "error",
    // Every component says what it takes (PropTypes), as GOLDEN_RULES.md 9 asks
    "react/prop-types": "error"
  }
};

config.overrides[1].rules['i18next/no-literal-string'][1].words = {
  exclude: [...i18nDefaults.words.exclude, /^[a-z][a-zA-Z0-9_]*$/, /^#[0-9a-fA-F]{3,8}$/]
};

module.exports = config;
