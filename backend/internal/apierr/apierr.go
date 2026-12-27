// Package apierr holds the errors a request can end with.
package apierr

import (
	"errors"
	"fmt"
)

// Error is a refusal with an HTTP status and the message the client shows.
type Error struct {
	Status  int
	Message string
}

func (e *Error) Error() string { return e.Message }

// New is a refusal with this status and message.
func New(status int, message string) *Error { return &Error{Status: status, Message: message} }

// Newf is New with a format.
func Newf(status int, format string, args ...any) *Error {
	return &Error{Status: status, Message: fmt.Sprintf(format, args...)}
}

// StatusOf is the HTTP status of err (0 when it is no *Error).
func StatusOf(err error) int {
	if e, ok := errors.AsType[*Error](err); ok {
		return e.Status
	}
	return 0
}

// RangeError is bad game input (an option or a move the rules refuse): always a
// 400 with its message, never logged. It ports the rules' `throw new RangeError`.
type RangeError struct{ Message string }

func (e *RangeError) Error() string { return e.Message }

// Range is a RangeError with this message.
func Range(message string) error { return &RangeError{Message: message} }

// Rangef is Range with a format.
func Rangef(format string, args ...any) error {
	return &RangeError{Message: fmt.Sprintf(format, args...)}
}
