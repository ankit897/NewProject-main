import type { ShellInputs } from '../src/shell-inputs';
import { LocalOwnerForm } from './LocalOwnerForm';
import burgundyPhoto from './photos/bag1.jpg';
import bluePhoto from './photos/bag2.jpg';

// These exact originals are approved for local practice only. Never discover other files.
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
  ],
};
