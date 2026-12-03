import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MODULE_CODES, ModuleContractDto } from './module-contract.dto';

const CONTRACT_ID = 'f0e1d2c3-b4a5-4678-9abc-def012345678';

function contract(lines: { code: string; priceToman: number }[]) {
  return plainToInstance(ModuleContractDto, {
    id: CONTRACT_ID,
    period: 'monthly',
    lines,
  });
}

describe('ModuleContractDto', () => {
  it('accepts appointments within the expanded module cap', async () => {
    const lines = MODULE_CODES.map((code) => ({ code, priceToman: 1000 }));

    expect(MODULE_CODES).toContain('appointments');
    expect(lines).toHaveLength(10);
    await expect(validate(contract([...lines]))).resolves.toHaveLength(0);
  });

  it('rejects module codes outside the contract catalog', async () => {
    const errors = await validate(
      contract([
        { code: 'appointments', priceToman: 0 },
        { code: 'unknown', priceToman: 0 },
      ]),
    );

    expect(errors.some((error) => error.property === 'lines')).toBe(true);
  });

  it('rejects duplicate module lines', async () => {
    const errors = await validate(
      contract([
        { code: 'appointments', priceToman: 0 },
        { code: 'appointments', priceToman: 0 },
      ]),
    );

    expect(errors.some((error) => error.property === 'lines')).toBe(true);
  });
});
