import React from 'react';
import { COUNTRY_REGIONS } from '../data/regions';

export const CountrySelectOptions: React.FC<{ showDefaultCurrency?: boolean }> = ({
  showDefaultCurrency = false,
}) => {
  return (
    <>
      {COUNTRY_REGIONS.map((group) => (
        <optgroup
          key={group.region}
          label={group.region}
          className="bg-[#111118] text-[#94A3B8]"
        >
          {group.countries.map((country) => (
            <option
              key={country.name}
              value={country.name}
              className="bg-[#111118] text-white"
            >
              {showDefaultCurrency
                ? `${country.name} (${country.defaultCurrency})`
                : country.name}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
};
