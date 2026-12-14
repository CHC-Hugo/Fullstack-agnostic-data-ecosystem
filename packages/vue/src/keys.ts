import type { InjectionKey } from 'vue';
import type { CoreDataService } from '@faehq/core';

export const FaeServiceKey: InjectionKey<CoreDataService> = Symbol('FaeService');
