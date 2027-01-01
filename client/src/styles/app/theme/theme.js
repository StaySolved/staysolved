// client/src/styles/app/theme/theme.js

const theme = {
    // 'light' or 'dark' (darkTheme.js). Components read colours from the theme they are
    // given, never from this file, so one switch changes every screen.
    mode: 'light',

    // Color Palette
    colors: {
      primary: {
        main: '#03063d',      // Deep blue - main brand color, as a FILL (buttons, active tabs, bars)
        light: '#2d3069',     // Lighter blue for hover states
        dark: '#020318',      // Darker blue for active states
        contrast: '#ffffff',   // White text on primary colors
        // The brand colour as TEXT or an icon on a surface. The same navy here; in the
        // dark theme the fill stays a blue that holds white text and these turn light.
        text: '#03063d',
        textSoft: '#2d3069',  // hover
        textStrong: '#020318' // active
      },
      secondary: {
        main: '#ff6900',      // Orange - for calls to action
        light: '#ff8533',     // Lighter orange for hover states
        dark: '#cc5500',      // Darker orange for active states
        contrast: '#ffffff'    // White text on secondary colors
      },
      status: {
        success: '#28a745',   // Softer forest green for success/operational
        warning: '#e6a000',   // Softer amber for warnings/in-progress
        error: '#c82333',     // Softer crimson for errors/stopped
        info: '#17a2b8',      // Softer teal for information
        // Text on the amber fill: dark in both themes (white on amber is 2.2:1)
        onWarning: '#212529'
      },
      neutral: {
        // White and black stay white and black in both themes: text and marks on a
        // coloured fill. A SURFACE (card, input, panel, menu) is background.light.
        white: '#ffffff',
        black: '#000000',
        background: {
          main: '#f8f9fa',    // Main background color (the page)
          light: '#ffffff',    // Surfaces: cards, inputs, panels, menus
          dark: '#e9ecef'     // Dark background for hover states
        },
        border: {
          light: '#dee2e6',   // Light border color
          main: '#ced4da',    // Main border color
          dark: '#adb5bd'     // Dark border color
        },
        text: {
          primary: '#212529',   // Primary text color
          secondary: '#6c757d', // Secondary text color
          disabled: '#adb5bd',  // Disabled text color
          hint: '#868e96'       // Hint text color
        },
        // Grey FILLS that hold white text or a white mark (a resolved card, a switch that
        // is off, a disabled button). Not the text greys: those turn light in the dark theme.
        fill: {
          main: '#6c757d',
          soft: '#868e96',
          disabled: '#adb5bd'
        }
      },
      // The veil behind a window
      overlay: '#21252980',
      // Pale tints behind a selected choice or a small badge, and the text that sits on them
      tint: { blue: '#dbeafe', amber: '#fef3c7', green: '#dcfce7', red: '#fef2f2', violet: '#ede9fe' },
      tintText: { amber: '#92400e', green: '#166534', red: '#dc2626' },
      tintBorder: { red: '#fecaca' },
      // The public pages (landing, install) and the demo tour.
      // Every text color passes 4.5:1 on white.
      site: {
        ink: '#1F2433',           // Default text
        body: '#3A4150',          // Paragraphs
        muted: '#545B6B',         // Small labels and captions
        line: '#E3E6EB',          // Card borders and dividers
        chipBorder: '#D5D9E0',    // Role and plant chips, secondary button borders
        surface: '#F5F6F8',       // Alternate section background, the check row
        surfaceStrong: '#F2F4F7', // Eyebrow pill, the hero visual's panel
        orangeTint: '#FFF1E6',    // Icon tiles, the selected problem tile
        orangeText: '#B84A00',    // Small orange labels and link hover (#ff6900 is too light for text)
        navyTint: '#EEF1F8',      // The "seen before" box
        barMuted: '#C9CEDA',      // The hero chart's other bars
        check: '#1E7B47',         // Check marks
        onNavyMuted: '#D5D9E6',   // Secondary text on navy
        onNavyLine: '#5A5F8C',    // Pill borders on navy (the demo bar)
        disabled: '#8A90A0',      // Disabled button text
        bar: '#03063d'            // The demo bar (the brand navy; a deeper navy in the dark theme)
      }
    },
  
    // Typography
    typography: {
      fontFamily: {
        body: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        display: 'SF Pro Display, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        mono: 'SF Mono, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
        // The public pages and the demo tour, self-hosted (@fontsource, loaded by SiteLayout.js)
        siteHeading: 'Barlow, system-ui, sans-serif',
        siteBody: 'Inter, system-ui, sans-serif'
      },
      fontSizes: {
        xs: '0.75rem',     // 12px
        sm: '0.875rem',    // 14px
        base: '1rem',      // 16px
        lg: '1.125rem',    // 18px
        xl: '1.25rem',     // 20px
        '2xl': '1.5rem',   // 24px
        '3xl': '1.875rem', // 30px
        '4xl': '2.25rem',  // 36px
        '5xl': '3rem'      // 48px
      },
      fontWeights: {
        light: 300,
        regular: 400,
        medium: 500,
        semibold: 600,
        bold: 700
      },
      lineHeights: {
        tight: 1.25,
        normal: 1.5,
        relaxed: 1.75
      }
    },
  
    // Sizes of the public pages and the demo tour, which follow
    // their own design rather than the app's scale
    site: {
      maxWidth: '1200px',
      narrowWidth: '860px',     // Questions
      phoneMax: '767px',        // Below the md breakpoint: the phone header and hero
      gutter: '24px',
      gutterPhone: '16px',
      sectionPadding: '88px',
      heroPadding: '64px 24px 80px',
      bandPadding: '80px',
      radius: { button: '10px', tile: '12px', card: '14px', panel: '16px', hero: '20px', pill: '999px' },
      control: { header: '44px', install: '52px', band: '54px', hero: '56px', chip: '40px' },
      cardShadow: '0 1px 3px rgba(3, 6, 61, 0.06)',
      tourShadow: '0 18px 50px rgba(3, 6, 61, 0.22), 0 2px 6px rgba(3, 6, 61, 0.08)',
      fontSizes: {
        hero: 'clamp(44px, 5vw, 70px)',
        heroPhone: '42px',
        section: 'clamp(32px, 3.4vw, 46px)',
        step: '30px',
        tourTitle: '26px',
        wordmark: '26px',
        wordmarkPhone: '24px',
        finding: '23px',
        footerMark: '22px',
        lead: '20px',
        card: '19px',
        sectionLead: '18px',
        text: '17px',
        base: '16px',
        small: '15px',
        caption: '14px',
        label: '13px'
      },
      lineHeights: { hero: 1.02, heading: 1.08, step: 1.1, finding: 1.22, card: 1.45, body: 1.55, answer: 1.6 }
    },

    // Spacing
    spacing: {
      0: '0',
      1: '0.25rem',      // 4px
      2: '0.5rem',       // 8px
      3: '0.75rem',      // 12px
      4: '1rem',         // 16px
      5: '1.5rem',       // 24px
      6: '2rem',         // 32px
      8: '3rem',         // 48px
      10: '4rem',        // 64px
      12: '6rem'         // 96px
    },
  
    // Breakpoints (mobile-first)
    breakpoints: {
      xs: '0px',
      sm: '576px',      // Small devices (landscape phones)
      md: '768px',      // Medium devices (tablets)
      lg: '992px',      // Large devices (desktops)
      xl: '1200px',     // Extra large devices
      xxl: '1400px'     // Extra extra large devices
    },
  
    // Border Radius
    borderRadius: {
      none: '0',
      sm: '0.125rem',    // 2px
      base: '0.25rem',   // 4px
      md: '0.375rem',    // 6px
      lg: '0.5rem',      // 8px
      xl: '0.75rem',     // 12px
      full: '9999px'     // Fully rounded
    },
  
    // Shadows
    shadows: {
      none: 'none',
      sm: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
      base: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px -1px rgba(0, 0, 0, 0.1)',
      md: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1)',
      lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)',
      xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)'
    },
  
    // Z-index
    zIndex: {
      behind: -1,
      base: 0,
      raised: 1,
      dropdown: 1000,
      sticky: 1020,
      fixed: 1030,
      modalBackdrop: 1040,
      modal: 1050,
      popover: 1060,
      tooltip: 1070
    },
  
    // Transitions
    transitions: {
      base: '0.2s ease-in-out',
      fast: '0.1s ease-in-out',
      slow: '0.3s ease-in-out'
    },
  
    // Layout
    container: {
      padding: {
        sm: '1rem',
        lg: '2rem'
      },
      maxWidth: {
        sm: '640px',
        md: '768px',
        lg: '1024px',
        xl: '1280px'
      }
    }
  };
  
  // Helper function to access theme values
  export const getThemeValue = (path) => {
    return path.split('.').reduce((obj, key) => obj && obj[key], theme);
  };
  
  export default theme;