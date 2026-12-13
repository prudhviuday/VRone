import { Pressed, createSystem } from '@iwsdk/core';
import { CharacterTarget } from './character-component.js';
import { nextClip, updateAnimationMixer } from './character-runtime.js';

export class CharacterSystem extends createSystem({
  character: { required: [CharacterTarget] },
  characterPressed: { required: [CharacterTarget, Pressed] },
}) {
  init() {
    // A controller trigger / pointer press on the character advances its clip.
    this.queries.characterPressed.subscribe('qualify', () => {
      nextClip();
    });
  }

  update(deltaSeconds) {
    updateAnimationMixer(deltaSeconds);
  }
}