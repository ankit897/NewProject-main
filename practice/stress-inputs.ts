import type { ShellInputs } from '../src/shell-inputs';
import { LocalOwnerForm } from './LocalOwnerForm';
import burgundyPhoto from './photos/bag1.jpg';
import bluePhoto from './photos/bag2.jpg';
import tallFixture from './photos/tall-ratio.png';

/**
 * The hardest layout this class has to hold: the two approved practice photographs at
 * portrait and landscape ratios, a generated extreme-ratio fixture, the longest allowed
 * name and a long configured origin behind every Bag Link.
 *
 * Only the automated checks on port 5175 load this. The learner's gallery keeps the two
 * real photographs in `inputs.ts`. Neither module can reach a release build.
 */
export const inputs: ShellInputs = {
  notice: 'Local exercise only. These photos and stock labels are not published listings.',
  LocalOwnerForm,
  slots: [
    {
      id: '60713a12-1925-4161-88a4-45ae13759ac1',
      name: 'Burgundy bag',
      stock: 'Available',
      photo: { src: burgundyPhoto, alt: 'Burgundy bag against a pale background in a portrait photo.' },
    },
    {
      id: 'a59e752d-c566-4d4f-8ec2-911dd81db9ea',
      name: 'Powder blue bag',
      stock: 'Sold out',
      photo: { src: bluePhoto, alt: 'Powder blue bag against a light background in a landscape photo.' },
    },
    {
      id: 'c7d4f0b2-3e81-4a6d-9f52-8b1c0a6e4d37',
      name: 'Tall geometry fixture with averylongunbreakablenametokenhere',
      stock: 'Available',
      photo: { src: tallFixture, alt: 'Generated test card in lime and paper bands at a very tall ratio.' },
    },
  ],
};
