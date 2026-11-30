import type { InteractionCommand } from './companionTypes.js';

export type PetId = 'billu' | 'billy';

export type PetInteraction = {
  command: InteractionCommand;
  label: string;
  key: string;
};

export type PetDefinition = {
  id: PetId;
  name: string;
  description: string;
  thumbnailPath: string;
  tricks: Record<'wave' | 'jump' | 'spin', string>;
  interactions: readonly PetInteraction[];
};

export const PETS: Record<PetId, PetDefinition> = {
  billu: {
    id: 'billu',
    name: 'Billu',
    description: 'A gentle little daydreamer.',
    thumbnailPath: 'billu_thumbnail.png',
    tricks: { wave: 'Wave', jump: 'Jump', spin: 'Spin' },
    interactions: [
      { command: 'nuzzle', label: 'Gentle nuzzle', key: 'H' },
      { command: 'peek', label: 'Curious peek', key: 'C' },
      { command: 'scoot', label: 'Little scoot', key: 'S' },
      { command: 'boop', label: 'Nose boop', key: 'B' }
    ]
  },
  billy: {
    id: 'billy',
    name: 'Billy',
    description: 'A tiny dancer with a spring in his step.',
    thumbnailPath: 'billy_thumbnail.png',
    tricks: { wave: 'Side-step', jump: 'Bunny hop', spin: 'Wiggle turn' },
    interactions: [
      { command: 'nuzzle', label: 'Cheek rub', key: 'H' },
      { command: 'peek', label: 'Peekaboo', key: 'C' },
      { command: 'scoot', label: 'Playful pounce', key: 'S' },
      { command: 'boop', label: 'Paw wave', key: 'B' }
    ]
  }
};

export function isPetId(value: unknown): value is PetId {
  return typeof value === 'string' && Object.hasOwn(PETS, value);
}

export function getPetDefinition(id: PetId): PetDefinition {
  return PETS[id];
}
