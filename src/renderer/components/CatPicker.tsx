import { useState } from 'react';
import { PETS, type PetId } from '../../shared/petTypes';
import { toSpriteAssetUrl } from '../../shared/spriteAssets';
import '../styles/pets.css';

type CatPickerProps = {
  selectedPetId: PetId;
  disabled: boolean;
  onSelect: (petId: PetId) => Promise<void>;
};

export function CatPicker({ selectedPetId, disabled, onSelect }: CatPickerProps) {
  const [savingPetId, setSavingPetId] = useState<PetId>();
  const [error, setError] = useState('');
  const [unavailablePreviews, setUnavailablePreviews] = useState<PetId[]>([]);
  const selectCat = async (petId: PetId) => {
    if (savingPetId || petId === selectedPetId) return;
    setError('');
    setSavingPetId(petId);
    try {
      await onSelect(petId);
    } catch {
      setError('Could not save your cat. Please try again.');
    } finally {
      setSavingPetId(undefined);
    }
  };

  return (
    <fieldset className="cat-picker" disabled={disabled}
      aria-describedby="cat-picker-note" aria-busy={Boolean(savingPetId)}>
      <legend>Your companion</legend>
      <div className="cat-picker-cards">
        {Object.values(PETS).map((pet) => (
          <label className="cat-card" key={pet.id} data-selected={selectedPetId === pet.id}>
            <input type="radio" name="companion-cat" value={pet.id} checked={selectedPetId === pet.id}
              aria-disabled={Boolean(savingPetId)}
              onChange={() => void selectCat(pet.id)} aria-describedby={`cat-description-${pet.id}`} />
            <span className="cat-card-art" aria-hidden="true">
              {unavailablePreviews.includes(pet.id)
                ? <span className="cat-preview-fallback">Preview unavailable</span>
                : <img src={toSpriteAssetUrl(pet.thumbnailPath, pet.id)} alt="" width={96} height={96}
                    onError={() => setUnavailablePreviews((current) => [...current, pet.id])} />}
            </span>
            <span className="cat-card-title">{pet.name}</span>
            <span className="cat-card-description" id={`cat-description-${pet.id}`}>{pet.description}</span>
            <span className="cat-card-selection" aria-hidden="true">
              {savingPetId === pet.id ? 'Switching…' : selectedPetId === pet.id ? 'Your companion' : 'Choose me'}
            </span>
          </label>
        ))}
      </div>
      <p className="settings-note" id="cat-picker-note">One little companion at a time. Your timers and reminders stay with you.</p>
      {error && <p className="cat-picker-error" role="alert">{error}</p>}
      <span className="cat-picker-status" role="status">{savingPetId ? `Switching to ${PETS[savingPetId].name}.` : ''}</span>
    </fieldset>
  );
}
