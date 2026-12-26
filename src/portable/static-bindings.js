// Static, closure-based glue for the pinned embind interface.
// The model and the WebAssembly bytecode are not compiled or changed here.
function createNamedFunction(name, body) {
  function wrapper() {
    'use strict';
    return body.apply(this, arguments);
  }
  Object.defineProperty(wrapper, 'name', { value: makeLegalFunctionName(name), configurable: true });
  return wrapper;
}

function craftInvokerFunction(humanName, argTypes, classType, invoke, target) {
  if (argTypes.length < 2) throwBindingError('Missing embind result or receiver');
  const expected = argTypes.length - 2;
  const method = argTypes[1] !== null && classType !== null;
  const first = method ? 1 : 2;
  const types = argTypes.slice(first);
  const stack = types.some(t => t.destructorFunction === undefined);
  const result = argTypes[0];
  const call = createNamedFunction(humanName, function() {
    if (arguments.length !== expected) throwBindingError(humanName + ' expects ' + expected + ' arguments');
    const cleanup = stack ? [] : null;
    const wired = [target];
    for (let i = first; i < argTypes.length; i++) {
      const input = i === 1 ? this : arguments[i - 2];
      wired.push(argTypes[i].toWireType(cleanup, input));
    }
    const value = invoke.apply(null, wired);
    if (stack) {
      runDestructors(cleanup);
    } else {
      for (let i = 0; i < types.length; i++) {
        const dispose = types[i].destructorFunction;
        if (dispose !== null) dispose(wired[i + 1]);
      }
    }
    if (result.name !== 'void') return result.fromWireType(value);
  });
  Object.defineProperty(call, 'length', { value: expected, configurable: true });
  return call;
}

function __emval_get_method_caller(count, pointers) {
  const types = __emval_lookupTypes(count, pointers);
  return __emval_addMethodCaller(function(receiver, name, cleanup, ptr) {
    const args = [];
    for (let i = 1; i < count; i++) {
      args.push(types[i].readValueFromPointer(ptr));
      ptr += types[i].argPackAdvance;
    }
    const result = receiver[name](...args);
    for (let i = 1; i < count; i++) {
      if (types[i].deleteObject) types[i].deleteObject(args[i - 1]);
    }
    if (!types[0].isVoid) return types[0].toWireType(cleanup, result);
  });
}
