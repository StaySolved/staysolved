// client/src/components/landing/ScreensSection.js
// The landing page's "Here is what it looks like": four of the app's own screens, taken from
// this site's demo plant, each with a caption saying who is doing what. The captions are the
// same for every plant (site.json, screens); each plant's folder, files and sizes are in
// plants.js. The pictures are English screens whatever the page's language.
//
// A phone stacks them. From a tablet up, a tall picture (a phone's screen) shares its row
// with the one after it, the two at the same height, and a wide one takes a row to itself.
// No picture is cropped or shown larger than it is.
//
// Each picture is a link to itself, so a phone can open it and zoom in.
//
// A picture the server doesn't have is left out, and with none the section is too: a plant
// whose pictures aren't there yet shows no broken frames.

// 1. React and React hooks
import React, { useState } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 9. Local/child components
import { Container, Heading, Lead, Muted, SectionIntro, SiteSection } from './SiteLayout';

// 10. Local constants/config
import { LANDING_SCREENS, SCREENS } from './content';

const Rows = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[6]};
  /* Until the site says which plant it is, the first plant's pictures must not show */
  visibility: ${({ $ready }) => ($ready ? 'visible' : 'hidden')};
`;

/**
 * One row of pictures. $share is the first picture's part of a shared row (see shareOf):
 * its column takes that part of what is left once the gap and the frames' own edges
 * (padding and border) are taken out, so both pictures come out the same height.
 */
const Row = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.spacing[6]} ${({ theme }) => theme.site.gutter};
  align-items: start;

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    grid-template-columns: ${({ theme, $share }) => ($share
    ? `calc((100% - ${theme.site.gutter} - 4 * (${theme.spacing[3]} + 1px)) * ${$share} + 2 * (${theme.spacing[3]} + 1px)) minmax(0, 1fr)`
    : 'minmax(0, 1fr)')};
  }
`;

const Shot = styled.figure`
  min-width: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const Frame = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.site.line};
  border-radius: ${({ theme }) => theme.site.radius.card};
  background: ${({ theme }) => theme.colors.site.surface};

  a {
    display: block;
  }

  /* Its width and height attributes hold its place while it loads; never wider than it is */
  img {
    display: block;
    max-width: 100%;
    height: auto;
    margin: 0 auto;
  }
`;

const Caption = styled.figcaption`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};

  h3 {
    margin: 0;
    font-size: ${({ theme }) => theme.site.fontSizes.card};
    font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
    color: ${({ theme }) => theme.colors.primary.main};
  }

  p {
    margin: 0;
    font-size: ${({ theme }) => theme.site.fontSizes.base};
    line-height: ${({ theme }) => theme.site.lineHeights.body};
    color: ${({ theme }) => theme.colors.site.body};
  }
`;

const isTall = shot => shot.height > shot.width;
const shape = shot => shot.width / shot.height;

/** The pictures in rows: a tall one shares its row with the one after it */
const rowsOf = shots => shots.reduce((rows, shot) => {
  const last = rows[rows.length - 1];
  if (last?.length === 1 && isTall(last[0])) last.push(shot);
  else rows.push([shot]);
  return rows;
}, []);

/** The first picture's part of a row of two: widths in this proportion give equal heights */
const shareOf = ([first, second]) => (second ? (shape(first) / (shape(first) + shape(second))).toFixed(4) : null);

function ScreensSection({ plant, ready = true }) {
  const { t } = useTranslation('site');
  // The pictures that failed to load, by address (another plant's are other addresses)
  const [missing, setMissing] = useState([]);
  const { folder, shots = {} } = plant.screens || {};
  const pictures = LANDING_SCREENS.filter(name => shots[name]).map(name => ({
    name,
    src: `${folder}/${shots[name].file}`,
    width: shots[name].width,
    height: shots[name].height,
    ...SCREENS.shots[name]
  })).filter(picture => !missing.includes(picture.src));

  if (!pictures.length) return null;

  return (
    <SiteSection id="screens">
      <Container>
        <SectionIntro>
          <Heading>{SCREENS.heading}</Heading>
          <Lead>{SCREENS.lead}</Lead>
        </SectionIntro>
        <Rows $ready={ready}>
          {rowsOf(pictures).map(row => (
            <Row key={row[0].name} $share={shareOf(row)}>
              {row.map(picture => (
                <Shot key={picture.src}>
                  <Frame>
                    {/* No address until the site has said which plant it is: a browser
                        fetches a hidden picture too, and these may be another plant's */}
                    {/* (a link to the picture itself: on a phone its words are too small to read) */}
                    <a href={ready ? picture.src : undefined}>
                      <img
                        src={ready ? picture.src : undefined}
                        alt={picture.alt}
                        width={picture.width}
                        height={picture.height}
                        loading="lazy"
                        decoding="async"
                        onError={() => setMissing(gone => [...gone, picture.src])}
                      />
                    </a>
                  </Frame>
                  <Caption>
                    <h3>{picture.title}</h3>
                    <p>{picture.text}</p>
                  </Caption>
                </Shot>
              ))}
            </Row>
          ))}
          <Muted>{t('landingPage.screensFrom', { plant: plant.name })}</Muted>
        </Rows>
      </Container>
    </SiteSection>
  );
}

ScreensSection.propTypes = {
  plant: PropTypes.shape({
    name: PropTypes.string.isRequired,
    screens: PropTypes.shape({
      folder: PropTypes.string.isRequired,
      shots: PropTypes.objectOf(PropTypes.shape({
        file: PropTypes.string.isRequired,
        width: PropTypes.number.isRequired,
        height: PropTypes.number.isRequired
      })).isRequired
    })
  }).isRequired,
  // false until the site has said which plant it is
  ready: PropTypes.bool
};

export default ScreensSection;
