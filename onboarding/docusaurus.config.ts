import type { Config } from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import { themes as prismThemes } from 'prism-react-renderer';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

// The upstream repository whose code this course embeds and cites. Every
// `<lang> reference` source embed points at this owner/repo at the pinned
// commit below. This is NOT the Pages host (see organizationName).
const UPSTREAM_OWNER = 'zcash';
const UPSTREAM_REPO = 'zcash-android-wallet-sdk';

// Pinned commit the whole course is built against. Recorded in
// onboarding/discovery.md. Resolve every source link against this SHA so the
// docs do not drift when upstream renames files.
const PIN = '0b917f2e3218e74e3f36a87bae5ccb9ee0e9b985';

// The account that hosts the `onboarding` branch and serves GitHub Pages.
const PAGES_OWNER = 'dannywillems';

const config: Config = {
  title: 'Zcash Android Wallet SDK: Onboarding',
  tagline:
    'A code-anchored graduate course for contributing to the Zcash Android Wallet SDK',
  favicon: 'img/favicon.svg',

  url: `https://${PAGES_OWNER}.github.io`,
  baseUrl: `/${UPSTREAM_REPO}/`,

  organizationName: PAGES_OWNER,
  projectName: UPSTREAM_REPO,

  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',

  markdown: {
    format: 'detect',
    hooks: {
      onBrokenMarkdownLinks: 'throw',
    },
  },

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  customFields: {
    upstreamOwner: UPSTREAM_OWNER,
    upstreamRepo: UPSTREAM_REPO,
    pin: PIN,
  },

  stylesheets: [
    {
      href: 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css',
      type: 'text/css',
      integrity:
        'sha384-nB0miv6/jRmo5UMMR1wu3Gz6NLsoTkbqJghGIsx//Rlm+ZU03BU6SQNC66uf4l5+',
      crossorigin: 'anonymous',
    },
  ],

  presets: [
    [
      'classic',
      {
        docs: {
          routeBasePath: '/',
          sidebarPath: './sidebars.ts',
          editUrl: `https://github.com/${PAGES_OWNER}/${UPSTREAM_REPO}/edit/onboarding/onboarding/`,
          remarkPlugins: [remarkMath],
          rehypePlugins: [rehypeKatex],
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themes: [
    [
      '@easyops-cn/docusaurus-search-local',
      {
        hashed: true,
        indexBlog: false,
        indexPages: true,
        language: ['en'],
        highlightSearchTermsOnTargetPage: true,
      },
    ],
    'docusaurus-theme-github-codeblock',
  ],

  themeConfig: {
    announcementBar: {
      id: 'ai-generated-disclaimer',
      content:
        'This site is automatically generated using Claude Code. Errors ' +
        'may have been introduced. The code is the law, always refer to ' +
        'the source in the zcash/zcash-android-wallet-sdk repository.',
      backgroundColor: '#fef3c7',
      textColor: '#78350f',
      isCloseable: false,
    },
    navbar: {
      title: 'Zcash Android SDK Onboarding',
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'courseSidebar',
          position: 'left',
          label: 'Course',
        },
        {
          href: `https://github.com/${PAGES_OWNER}/${UPSTREAM_REPO}/tree/onboarding/onboarding`,
          label: 'Course source',
          position: 'right',
        },
        {
          href: `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}`,
          label: 'Upstream SDK',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Course',
          items: [
            { label: 'Home', to: '/' },
            {
              label: 'Course source (onboarding branch)',
              href: `https://github.com/${PAGES_OWNER}/${UPSTREAM_REPO}/tree/onboarding/onboarding`,
            },
          ],
        },
        {
          title: 'Upstream',
          items: [
            {
              label: 'zcash/zcash-android-wallet-sdk',
              href: `https://github.com/${UPSTREAM_OWNER}/${UPSTREAM_REPO}`,
            },
            {
              label: 'librustzcash',
              href: 'https://github.com/zcash/librustzcash',
            },
            {
              label: 'lightwalletd',
              href: 'https://github.com/zcash/lightwalletd',
            },
          ],
        },
        {
          title: 'Specifications',
          items: [
            {
              label: 'Zcash Protocol Specification',
              href: 'https://zips.z.cash/protocol/protocol.pdf',
            },
            {
              label: 'ZIP index',
              href: 'https://zips.z.cash',
            },
            {
              label: 'Wallet threat model',
              href: 'https://zcash.readthedocs.io/en/latest/rtd_pages/wallet_threat_model.html',
            },
          ],
        },
      ],
      copyright:
        'Auto-generated onboarding course. Not authoritative. Refer to the upstream sources.',
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
      additionalLanguages: [
        'bash',
        'toml',
        'json',
        'yaml',
        'kotlin',
        'rust',
        'java',
        'groovy',
        'protobuf',
        'sql',
      ],
    },
    colorMode: {
      respectPrefersColorScheme: true,
    },
    codeblock: {
      showGithubLink: true,
      githubLinkLabel: 'View on GitHub',
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
