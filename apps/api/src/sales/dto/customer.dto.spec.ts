import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateCustomerDto, CustomerPhoneDto } from './customer.dto';

const values = (count: number) => Array.from({ length: count }, (_, index) => ({
  phone: `0912000${String(index).padStart(4, '0')}`,
}));
const customer = (phones?: unknown) =>
  plainToInstance(CreateCustomerDto, { firstName: 'Fixture', phones });

describe('CreateCustomerDto phone collection', () => {
  it.each([10, 11, 21])('accepts and transforms %i phones', (count) => {
    const dto = customer(values(count));
    expect(validateSync(dto)).toEqual([]);
    expect(dto.phones).toHaveLength(count);
    expect(dto.phones?.every(phone => phone instanceof CustomerPhoneDto)).toBe(true);
  });

  it('still permits omitted phones', () => {
    expect(validateSync(customer())).toEqual([]);
  });

  it('rejects a non-array', () => {
    const phones = validateSync(customer('invalid')).find(error => error.property === 'phones');
    expect(phones?.constraints).toHaveProperty('isArray');
  });

  it('validates the twenty-first array entry', () => {
    const errors = validateSync(customer([...values(20), { phone: 1234 }]));
    const phones = errors.find(error => error.property === 'phones');
    const phone = phones?.children?.find(entry => entry.property === '20')?.children?.find(entry => entry.property === 'phone');
    expect(phone?.constraints).toHaveProperty('isString');
  });
});
