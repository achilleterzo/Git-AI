// Event names are stored and passed to scripts as `PostTagPush`; people read "Post Tag Push".
const eventLabel = name => String(name || '').replace(/([a-z])([A-Z])/g, '$1 $2')

export default eventLabel
