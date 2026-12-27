"use client";

import { toggleFollowedCategory } from "@/lib/device-data";
import { InstallInstructions } from "../install-instructions";
import { useDeviceChange, useDeviceData, type PushConfig } from "../use-device";

export function FollowedCategories({ categories, push }: { categories: { id: number; name: string }[]; push: PushConfig }) {
  const followed = new Set(useDeviceData().followedCategories.map(({ id }) => id));
  const { change, error, showInstall } = useDeviceChange(push);

  return (
    <>
      <fieldset className="choices follow">
        <legend>Categorias que você segue</legend>
        {categories.map(({ id, name }) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={followed.has(id)}
              onChange={() => change((data) => toggleFollowedCategory(data, id, new Date()))}
            />{" "}
            {name}
          </label>
        ))}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {showInstall && <InstallInstructions />}
    </>
  );
}
