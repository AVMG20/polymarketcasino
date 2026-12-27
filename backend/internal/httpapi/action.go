package httpapi

import (
	"context"

	"polynuxcasino/internal/app"
)

// action is an endpoint of My Casino that changes something: parse the body, do it,
// answer with the casino as it is then.
func action[Body any](
	parse func(body any) (Body, error),
	do func(ctx context.Context, playerID string, body Body, now int64) (*app.TycoonActionResponse, error),
	now func() int64,
) func(r request) (any, error) {
	return func(r request) (any, error) {
		body, err := parse(r.body)
		if err != nil {
			return nil, err
		}
		return do(r.Context(), r.playerID, body, now())
	}
}
