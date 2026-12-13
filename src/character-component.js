import { createComponent } from '@iwsdk/core';

// Marks the character entity so the CharacterSystem can react to controller
// and pointer presses using IWSDK's shared input pipeline.
export const CharacterTarget = createComponent('CharacterTarget', {});