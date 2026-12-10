# GrievanceGuard Design System

**Source of Truth:** [DesignMD Apple Specification](https://designmd.me/discover/apple/raw)

GrievanceGuard follows a light-theme-only visual system grounded in refined minimalism, generous whitespace, high-contrast typography, and color-blocking elevation without decorative shadows, gradients, or meshes.

## 1. Color Tokens

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--color-primary` | `#0071E3` | Primary CTA, focus-visible ring |
| `--color-accent` | `#2997FF` | Secondary CTA outline, text links |
| `--color-on-primary` | `#FFFFFF` | Text on primary CTA |
| `--color-canvas` | `#FFFFFF` | Page background |
| `--color-surface` | `#F5F5F7` | Card and panel surfaces |
| `--color-ink` | `#000000` | Headings and primary emphasis |
| `--color-body` | `#1D1D1F` | Standard body copy |
| `--color-muted` | `#6E6E73` | Secondary text, captions |
| `--color-faint` | `#86868B` | Tertiary text, placeholders |
| `--color-hairline` | `#D2D2D7` | Minimal 1px borders and dividers |

> **Constraint:** Do not invent semantic status badge colors (e.g., green/amber/red). Communicate status through clear typography, surface contrast, and hairline structure.

## 2. Typography

- **Display / Headings:** `SF Pro Display`, `-apple-system`, `BlinkMacSystemFont`, `"Segoe UI"`, `Roboto`, `sans-serif`
- **Body / UI:** `SF Pro Text`, `-apple-system`, `BlinkMacSystemFont`, `"Segoe UI"`, `Roboto`, `sans-serif`

| Style | Size | Weight | Line Height | Letter Spacing |
| :--- | :--- | :--- | :--- | :--- |
| `display-xl` | `80px` | `600` | `1.05` | `-1.2px` |
| `display-lg` | `64px` | `600` | `1.06` | `-0.58px` |
| `display-md` | `56px` | `600` | `1.07` | `-0.28px` |
| `display-sm` | `48px` | `600` | `1.08` | `-0.14px` |
| `display-xs` | `40px` | `600` | `1.10` | `0px` |
| `heading-xl` | `32px` | `600` | `1.13` | `0.13px` |
| `heading-lg` | `28px` | `400` | `1.14` | `0.2px` |
| `heading-lg-strong` | `28px` | `600` | `1.14` | `0.2px` |
| `heading-md` | `24px` | `600` | `1.17` | `0.22px` |
| `heading-sm` | `19px` | `600` | `1.21` | `0.23px` |
| `heading-xs` | `14.04px` | `600` | `1.33` | `-0.12px` |
| `body-md` | `17px` | `400` | `1.47` (display-compact `1.18`) | `-0.37px` |
| `body-md-strong` | `17px` | `600` | `1.47` | `-0.37px` |
| `body-sm` | `14px` | `400` | `1.29` | `-0.22px` |
| `body-xs` | `12px` | `400` | `1.33` | `-0.12px` |

## 3. Spacing Scale

All spacing derives from the measured scale:
`8px`, `12px`, `16px`, `20px`, `24px`, `28px`, `32px`, `36px`, `40px`, `44px`.

- **Container max width:** `980px` with `12px` horizontal padding.
- **Section rhythm:** `40px` (`--space-section`) and `44px` (`--space-band`).
- **Component padding:** `20px` (`--space-md`) or `24px` (`--space-lg`).

## 4. Radii & Controls

- **Radii:** `8px` (`xs`), `11px` (`sm`), `28px` (`md`), `9999px` (`full` pill).
- **Buttons:** Primary and secondary buttons are pill-shaped (`9999px`) with a minimum interactive height of `44px`.
- **Accessibility:** Keyboard focus uses a visible `2px` outline in `#0071E3` (`--color-primary`) with offset. Disabled states use opacity (`0.36`–`0.42`) rather than custom greyed colors.
