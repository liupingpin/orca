import type { ConnectorDeliveryResult } from '../../shared/connectors/connector-cloud-contract'
import type { DispatchedDelivery } from './connector-deliveries'

export function settle(
  call: () => Promise<ConnectorDeliveryResult>
): Promise<ConnectorDeliveryResult> {
  let running: Promise<ConnectorDeliveryResult>
  try {
    running = call()
  } catch (error) {
    running = Promise.reject(error)
  }
  return running.catch((error: unknown): ConnectorDeliveryResult => ({
    outcome: 'refused',
    reason: error instanceof Error && error.message ? error.message : 'failed'
  }))
}

/** A delivery the machine handles as a whole, confirmed only by its done; false is `refusal`. */
export const doneOnly = <T>(
  deliveryId: string,
  handle: ((delivery: T) => Promise<boolean>) | undefined,
  delivery: T,
  refusal: string
): DispatchedDelivery =>
  doneResult(
    deliveryId,
    handle &&
      (async () =>
        (await handle(delivery))
          ? { outcome: 'accepted' }
          : { outcome: 'refused', reason: refusal })
  )
export const doneResult = (
  deliveryId: string,
  run: (() => Promise<ConnectorDeliveryResult>) | undefined
): DispatchedDelivery =>
  run
    ? { deliveryId, received: false, done: settle(run) }
    : refuse(deliveryId, { outcome: 'unsupported' })
export function refuse(deliveryId: string, result: ConnectorDeliveryResult): DispatchedDelivery {
  return { deliveryId, received: false, done: Promise.resolve(result) }
}
