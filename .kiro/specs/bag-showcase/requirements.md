# Requirements Document

## Introduction

Bag Showcase takes visitors from a shop’s Instagram bio to a mobile catalogue of the owner’s actual bags and purses. Visitors choose a bag and ask the owner for a price on Instagram. The owner can supply the brand name, handle, photos and palette later. Hiding a bag controls what the catalogue serves; recall of shared images, screenshots or previously obtained direct photo URLs is outside scope.

## Glossary

- **Showcase**: The public catalogue and its private editing area.
- **Owner**: The single person authorized to manage the catalogue.
- **Visitor**: A person browsing the public catalogue, with no account required.
- **Listing**: A bag or purse record with the Owner’s photograph of the actual item, a short name, an optional bag type, a stock status (Available or Sold out) and a visibility state (published or hidden).
- **Gallery**: The public collection of published Listings reached from the Instagram bio.
- **Bag Link**: The unique web address for one Listing’s detail page.
- **Public Query**: A request for one or more Listings without Owner access, including a request to an application programming interface (API).
- **Page Metadata**: Machine-readable page information, including structured data and link-preview titles, descriptions and images.
- **DM**: A direct message that a Visitor composes and sends on Instagram.
- **CSS pixel**: A device-independent unit used to measure web layouts and touch targets.
- **Viewport**: The visible portion of a page within the browser.
- **Editorial Typography**: A type hierarchy that uses expressive display styling for headings and legible styling for body text and controls.
- **Listing Card**: The Gallery region that presents one published Listing.
- **Liquid-Glass Surface**: A translucent interface surface that visually separates navigation, card or action content from content behind the surface.
- **Opaque Neutral Mat**: A fully opaque white, black or gray surface directly behind a Listing photo that leaves the photo’s source color values unchanged.
- **Opacity Animation**: A visual transition that changes an element’s transparency over time.
- **Parallax**: A motion treatment that moves visual layers at different rates during scrolling.
- **Layout Shift**: A change to content’s page position caused by page rendering or animation after the content’s layout space is presented.
- **Backdrop Filtering**: Browser-supported visual processing of content behind a translucent surface.
- **Solid Fallback**: An opaque alternative to a Liquid-Glass Surface used when Backdrop Filtering is unsupported.
- **Scroll-Triggered Motion**: Nonessential visual motion that begins when a page region reaches a defined position in the Viewport.
- **Motion Script**: An optional page script that starts or controls Scroll-Triggered Motion.
- **Progressive Enhancement**: Addition of optional visual behavior while the underlying content and controls remain visible and usable without the optional behavior.
- **Visibility Observer**: An optional browser mechanism that detects whether a page region has reached a defined position in the Viewport.
- **Reduced Motion Preference**: A device or browser setting, including `prefers-reduced-motion`, that requests less nonessential motion.
- **Hero Region**: The primary introductory region at the top of a public page.
- **Expressive Transition**: The single Scroll-Triggered Motion treatment on a page that may use more movement or visual change than repeated Listing Card and control reveals.
- **Native Scrolling**: Visitor-controlled browser scrolling by touch, wheel, keyboard or assistive input, without snapping, locking, forced repositioning or input interception.
- **Project Guide**: The later design recommendation, launch checks, Owner handoff and learning materials. A **Class** is one practical learning unit.
- **Provider Subdomain**: A web address supplied by a hosting provider without a custom domain purchase.
- **MCP**: Model Context Protocol, used in a developer lesson to read a sample resource.
- **Release Build**: The site files prepared from the local project for publication.
- **Static Hosting**: A provider service that serves the files in a Release Build at a public web address (URL).
- **Deployment Class**: The Project Guide’s written build-to-public-URL lesson for a first-time developer.

## Requirements

### Requirement 1: Browse from Instagram

**User Story:** As a Visitor, I want to go from the Instagram bio to an individual bag, so that I can identify the item I want to ask about.

#### Acceptance Criteria

1. WHEN a Visitor opens the catalogue address from the shop’s Instagram bio, THE Showcase SHALL display the Gallery without requiring sign-in.
2. THE Showcase SHALL present each published Listing in the Gallery with the Owner’s photo, short name, current stock status and a selectable Bag Link.
3. WHEN a Visitor opens a published Listing’s Bag Link directly, THE Showcase SHALL show the matching photo, short name and stock status without requiring sign-in.

### Requirement 2: Ask for a price by DM

**User Story:** As a Visitor, I want to send a bag reference to the Owner, so that the Owner knows which bag to quote.

#### Acceptance Criteria

1. THE Showcase SHALL instruct the Visitor on each published bag page to copy the Bag Link or take a screenshot, then DM the link or screenshot to the displayed Owner handle to ask for a price.
2. THE Showcase SHALL offer **Open Instagram** on each published bag page to open the Owner’s configured Instagram profile or conversation, leaving message entry, attachment and sending to the Visitor.
3. THE Showcase SHALL offer **Copy link** on each published bag page to copy the displayed Listing’s Bag Link to the device clipboard.
4. IF clipboard copying fails, THEN THE Showcase SHALL present the same Bag Link as selectable text for manual copying.

### Requirement 3: Publish and edit from a phone

**User Story:** As the Owner, I want to maintain the catalogue from my phone, so that adding or correcting a bag does not require a developer.

#### Acceptance Criteria

1. THE Showcase SHALL restrict all catalogue changes to the signed-in Owner.
2. WHEN the Owner supplies only a real bag photo and a short name on a phone and selects **Publish** once, THE Showcase SHALL publish the Listing.
3. THE Showcase SHALL let the Owner change a Listing’s photo, short name or bag type from a phone without editing code or manually deploying the site.

### Requirement 4: Change stock or visibility

**User Story:** As the Owner, I want to mark a bag sold out, restock it or take it off display, so that existing links reflect my current catalogue.

#### Acceptance Criteria

1. WHEN the Owner taps a Listing’s stock control once, THE Showcase SHALL switch between Available and Sold out while retaining the existing photo and visibility state.
2. THE Showcase SHALL preserve the Bag Link across changes to a Listing’s name, type, photo or stock status.
3. WHEN the Owner selects **Hide**, THE Showcase SHALL exclude the selected Listing and all corresponding details from the Gallery and every Public Query response until restoration.
4. IF a requested Bag Link refers to a hidden or unknown Listing, THEN THE Showcase SHALL return the same neutral unavailable screen with no Listing details in the page or Page Metadata.
5. WHEN the Owner restores a hidden Listing, THE Showcase SHALL republish the saved content and stock status at the original Bag Link.

### Requirement 5: Keep pricing and sales off-site

**User Story:** As the Owner, I want to discuss prices privately, so that the catalogue does not quote prices or take orders.

#### Acceptance Criteria

1. THE Showcase SHALL omit price fields from Listing records and Owner forms.
2. THE Showcase SHALL omit price amounts and price fields from public pages, Page Metadata and Public Query responses.
3. THE Showcase SHALL exclude cart, checkout and payment functions from the site.

### Requirement 6: Give the catalogue an accessible Gen-Z look

**User Story:** As a Visitor, I want an artistic catalogue with clear photos and controls, so that I can judge a bag’s appearance and use the site on my phone.

#### Acceptance Criteria

1. THE Showcase SHALL use Editorial Typography for headings and confine decorative collage accents to space clear of photos, text and controls.
2. THE Showcase SHALL render each Listing photo on an Opaque Neutral Mat at the source aspect ratio, with the source color values unchanged and without blur, tint, filter, Opacity Animation, Parallax or overlay.
3. THE Showcase SHALL show stock status with the text **Available** or **Sold out** wherever status appears, independent of color.
4. THE Showcase SHALL maintain a text-to-background contrast ratio of at least 4.5:1 for catalogue text and control labels, including text and control labels on each Liquid-Glass Surface in every supported visual state.
5. THE Showcase SHALL fit public pages and Owner forms within a 320 CSS pixel viewport without horizontal page scrolling.
6. THE Showcase SHALL provide touch targets of at least 44 by 44 CSS pixels for Visitor and Owner actions.
7. WHILE the Reduced Motion Preference is active, THE Showcase SHALL disable nonessential motion and display all motion-controlled content and controls in the final visible state on initial render.
8. THE Showcase SHALL use Liquid-Glass Surfaces around navigation content, Listing Cards and groups of Visitor or Owner actions without covering a Listing photo.
9. IF Backdrop Filtering is unsupported, THEN THE Showcase SHALL display each Liquid-Glass Surface as a Solid Fallback with text and control-label contrast of at least 4.5:1.
10. THE Showcase SHALL apply Scroll-Triggered Motion as a Progressive Enhancement to catalogue content and controls that remain visible and usable without Scroll-Triggered Motion.
11. IF a Motion Script or Visibility Observer is unavailable or fails, THEN THE Showcase SHALL display all motion-controlled content and controls in the final visible state.
12. WHERE Scroll-Triggered Motion is enabled, THE Showcase SHALL prevent Layout Shift by reserving each moving element’s final layout space before motion begins and keeping surrounding content in the same layout positions throughout motion.
13. WHILE Scroll-Triggered Motion is active, THE Showcase SHALL keep every visible control enabled, visible and operable.
14. WHERE Scroll-Triggered Motion is enabled, THE Showcase SHALL limit each repeated Listing Card and repeated control reveal to one non-repeating transition lasting no more than 200 milliseconds with no more than 8 CSS pixels of movement.
15. WHERE Scroll-Triggered Motion is enabled, THE Showcase SHALL provide one Expressive Transition in the Hero Region or at one section boundary, lasting no more than 500 milliseconds and ending without repeating or continuous movement.
16. THE Showcase SHALL limit each nonessential motion effect to one finite transition that ends in a static final state.
17. THE Showcase SHALL use Native Scrolling on every public page and Owner form.

### Requirement 7: Verify a zero-cost launch and hand over operation

**User Story:** As the Owner, I want to know the launch costs, limits and upkeep steps, so that I can run the catalogue for my business without unexpected charges.

#### Acceptance Criteria

1. THE Project Guide SHALL specify a commercial-use launch on Provider Subdomains with zero setup and recurring fees at the stated usage.
2. THE Project Guide SHALL cite dated official provider sources for commercial-use permission, applicable free quotas and the outcome of exceeding each quota.
3. THE Project Guide SHALL compare projected usage with each applicable free quota, including photo storage and monthly data transfer, using stated assumptions for bag count, photo size, visits and updates.
4. IF business-use permission, sufficient free capacity or protection from automatic charges remains unverified, THEN THE Project Guide SHALL mark the configuration as blocked for zero-cost launch.
5. THE Project Guide SHALL give an expected result for each setup check: bio address on a phone, Owner-only editing, photo publication, both sharing actions, hidden Listing access and quota settings.
6. THE Project Guide SHALL provide an Owner handoff with steps to publish, edit, change stock, hide and restore a practice Listing, check usage and act before a free limit is reached.
7. THE Deployment Class SHALL require the learner to match the selected provider account, project, database, hosting site and Owner identity to the Owner’s intended targets before any live change.
8. THE Deployment Class SHALL mark each live step as requiring separate, explicit Owner permission for the named action on the confirmed target.
9. THE Deployment Class SHALL require a passing permission check on the confirmed database before publishing any real catalogue content, including photos: with practice data, the database accepts writes by the signed-in Owner and denies writes by a signed-out Visitor and by a signed-in user other than the Owner.

### Requirement 8: Learn the build in testable classes

**User Story:** As a developer, I want a justified stack choice and practical classes, so that I can build the showcase in steps and check my work.

#### Acceptance Criteria

1. THE Project Guide SHALL justify one full-stack recommendation in the later design, covering visitor pages, Owner sign-in, Listing data and photo storage against the mobile publishing and zero-cost requirements.
2. THE Project Guide SHALL divide the build into Classes with a learning goal, an exercise and an observable pass/fail check for each Class.
3. THE Project Guide SHALL include one developer-only MCP Class limited to reading a local sample resource without write access, production credentials or a live-site connection.
4. THE Showcase SHALL support all Visitor and Owner actions without installing or running MCP tools.
5. THE Project Guide SHALL provide a written Deployment Class for a first-time developer, with prerequisites, numbered commands or screen actions for the recommended stack and an expected result for each step.
6. THE Deployment Class SHALL show how to create the Release Build locally, locate the output folder and preview the built Gallery from that folder.
7. THE Deployment Class SHALL show how to publish the checked output folder to the confirmed Static Hosting site after the zero-cost and live permission checks pass, including where to find the public URL assigned by the provider.
8. THE Deployment Class SHALL specify a signed-out check of both actual public addresses after an authorized deployment: opening the Provider Subdomain shows the Gallery, and opening a published practice Listing’s Bag Link directly on that subdomain shows the matching photo, short name and stock status.
9. THE Deployment Class SHALL end the live instructions with an Owner handoff of the verified Gallery URL, the verified Bag Link and the operating steps in criterion 7.6.
10. WHILE a launch check or live permission is outstanding, THE Project Guide SHALL let the learner complete the written Deployment Class and a local rehearsal using practice data without live access, with unperformed live steps marked pending.
11.Developer should have all the access.
12.also it should be mobile friendly coz user will redirect from instagram it UI should be very smooth and eye catchy and also if we want ad something like festival campaign that also my client can edit and past a poster or something.
13. Maybe more things can come up or edit be flexible with the website.